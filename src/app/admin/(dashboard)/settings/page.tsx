import { AiSettingsPanel } from "@/components/admin/ai-settings-panel";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { getAiConfigForAdmin } from "@/lib/services/ai-config.service";
import { getSettings } from "@/lib/services/settings.service";
import { TelegramTestButton } from "@/components/admin/telegram-test-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateSettingsAction } from "./actions";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-hairline flex flex-col gap-4 rounded-none border bg-white p-5">
      <h2 className="text-eyebrow text-caption-sm text-mute">{title}</h2>
      {children}
    </div>
  );
}

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  await connectDB();
  const [settings, session, aiSettings] = await Promise.all([
    getSettings(),
    auth(),
    getAiConfigForAdmin(),
  ]);
  const isSuperAdmin = session?.user?.role === "superadmin";

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-ink-900 text-heading-lg">Settings</h1>

      {error && (
        <p className="border-sale-500 bg-sale-50 text-sale-700 text-body-sm rounded-none border px-4 py-3">
          {error}
        </p>
      )}

      <form action={updateSettingsAction} className="flex flex-col gap-6">
        <Section title="Delivery fee (৳)">
          <div className="flex flex-col gap-1.5 sm:w-1/3">
            <Label htmlFor="deliveryFeeNationwide">All of Bangladesh</Label>
            <Input
              id="deliveryFeeNationwide"
              name="deliveryFeeNationwide"
              type="number"
              min="0"
              defaultValue={settings.deliveryFee.nationwide}
              required
            />
          </div>
        </Section>

        <Section title="Store contact">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="storeContactPhone">Phone</Label>
              <Input
                id="storeContactPhone"
                name="storeContactPhone"
                defaultValue={settings.storeContact.phone}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="storeContactEmail">Email</Label>
              <Input
                id="storeContactEmail"
                name="storeContactEmail"
                type="email"
                defaultValue={settings.storeContact.email}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="storeContactAddress">Address</Label>
              <Input
                id="storeContactAddress"
                name="storeContactAddress"
                defaultValue={settings.storeContact.address}
                required
              />
            </div>
          </div>
        </Section>

        <Section title="Social links">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="facebook">Facebook</Label>
              <Input id="facebook" name="facebook" defaultValue={settings.socialLinks.facebook} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="instagram">Instagram</Label>
              <Input
                id="instagram"
                name="instagram"
                defaultValue={settings.socialLinks.instagram}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tiktok">TikTok</Label>
              <Input id="tiktok" name="tiktok" defaultValue={settings.socialLinks.tiktok} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="youtube">YouTube</Label>
              <Input id="youtube" name="youtube" defaultValue={settings.socialLinks.youtube} />
            </div>
          </div>
        </Section>

        <Section title="Announcement bar">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="announcementEn">English</Label>
            <Input
              id="announcementEn"
              name="announcementEn"
              defaultValue={settings.announcement?.en}
            />
          </div>
        </Section>

        <Section title="Risk thresholds">
          <div className="flex flex-col gap-1.5 sm:w-1/3">
            <Label htmlFor="largeOrderAmount">Large order amount (৳)</Label>
            <Input
              id="largeOrderAmount"
              name="largeOrderAmount"
              type="number"
              min="0"
              defaultValue={settings.riskThresholds.largeOrderAmount}
              required
            />
          </div>
        </Section>

        <Button type="submit" variant="primary" className="w-fit">
          Save settings
        </Button>
      </form>

      {/* Outside the settings form - this button sends a message, it doesn't save anything. */}
      <Section title="Order alerts (Telegram)">
        <p className="text-body-sm text-charcoal">
          New orders are posted to the team&apos;s Telegram group. Use this to check the alert setup
          without placing an order.
        </p>
        <TelegramTestButton />
      </Section>

      {/* Its own save flow (API routes) - the key is write-only and superadmin-only. */}
      <Section title="AI auto-fill">
        {isSuperAdmin ? (
          <AiSettingsPanel initial={aiSettings} />
        ) : (
          <p className="text-body-sm text-charcoal">
            {aiSettings.config?.apiKeyHint
              ? `In use: ${aiSettings.config.model}.`
              : aiSettings.envFallback
                ? "In use: Google Gemini from the Netlify environment."
                : "AI auto-fill is off."}{" "}
            Only a superadmin can change the AI provider.
          </p>
        )}
      </Section>
    </div>
  );
}
