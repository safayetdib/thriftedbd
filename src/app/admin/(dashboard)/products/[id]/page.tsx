import { notFound } from "next/navigation";
import { connectDB } from "@/lib/db";
import { getProductForAdmin } from "@/lib/services/product.service";
import { getPublicSettings } from "@/lib/services/settings.service";
import { getCategoryTreeOptions } from "@/lib/services/category.service";
import { getActiveColors } from "@/lib/services/color.service";
import { getActiveOwners } from "@/lib/services/owner.service";
import { ProductForm } from "@/components/admin/product-form";
import { ConfirmableForm } from "@/components/admin/confirmable-form";
import { DownloadPhotosButton } from "@/components/admin/download-photos-button";
import { archiveProductAction } from "../actions";
import { Button } from "@/components/ui/button";
import type { IProductImage } from "@/models/Product";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  await connectDB();
  const [product, categoryOptions, colors, owners, settings] = await Promise.all([
    getProductForAdmin(id),
    getCategoryTreeOptions(),
    getActiveColors(),
    getActiveOwners(),
    getPublicSettings(),
  ]);
  if (!product) notFound();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-ink-900 text-heading-lg">Edit product</h1>
        <div className="flex items-start gap-3">
          <DownloadPhotosButton
            title={product.title.en}
            urls={[...product.images]
              .sort((a: IProductImage, b: IProductImage) => (a.order ?? 0) - (b.order ?? 0))
              .map((img: IProductImage) => img.url)}
          />
          {product.status !== "ARCHIVED" && (
            <ConfirmableForm
              action={archiveProductAction.bind(null, id)}
              title={`Archive "${product.title.en}"?`}
              description="It will be hidden from the storefront and admin product list. You can't undo this from here."
              confirmLabel="Archive"
              confirmVariant="destructive"
            >
              <Button type="submit" variant="destructive" size="sm">
                Archive
              </Button>
            </ConfirmableForm>
          )}
        </div>
      </div>
      <ProductForm
        productId={id}
        initial={{
          slug: product.slug,
          title: product.title,
          brand: product.brand,
          categoryId: String(product.categoryId),
          price: product.price,
          compareAtPrice: product.compareAtPrice,
          images: product.images.map((img: IProductImage, i: number) => ({
            url: img.url,
            key: img.key,
            order: img.order ?? i,
          })),
          size: product.size,
          colorId: product.colorId ? String(product.colorId) : undefined,
          ownerId: String(product.ownerId),
          grade: product.grade,
          condition: product.condition,
          description: product.description,
          notes: product.notes,
          status: product.status,
          socialPost: product.socialPost && {
            facebookBody: product.socialPost.facebookBody ?? "",
            instagramCaption: product.socialPost.instagramCaption ?? "",
            hashtags: product.socialPost.hashtags ?? [],
            generatedAt: product.socialPost.generatedAt?.toISOString(),
          },
        }}
        categories={categoryOptions.map((c) => ({ _id: c._id, name: { en: c.label } }))}
        colors={colors.map((c) => ({ _id: String(c._id), name: c.name }))}
        owners={owners.map((o) => ({ _id: String(o._id), name: o.name }))}
        deliveryFee={settings.deliveryFee.nationwide}
      />
    </div>
  );
}
