import mongoose, { Schema, type Document, type Types } from "mongoose";
import {
  i18nTextOptionalSchema,
  i18nTextSchema,
  type I18nText,
  type I18nTextOptional,
} from "./shared";

export type ProductGrade = "T" | "B" | "M" | "W" | "O";
export type ProductCondition = "Excellent" | "Good" | "Fair";
export type ProductStatus = "DRAFT" | "ACTIVE" | "SOLD" | "ARCHIVED";

export interface IProductImage {
  url: string;
  key: string;
  alt: I18nTextOptional;
  order: number;
}

export interface IProductSize {
  type: "standard" | "measurement" | "custom";
  standard?: string;
  measurements?: {
    chest?: number;
    length?: number;
    sleeve?: number;
    waist?: number;
  };
  custom?: string;
}

export interface IProduct extends Document {
  sku: string;
  slug: string;
  title: I18nText;
  brand?: string;
  categoryId: Types.ObjectId;
  categoryPath: I18nText;
  price: number;
  compareAtPrice?: number;
  images: IProductImage[];
  size?: IProductSize;
  colorId?: Types.ObjectId;
  color?: I18nText;
  ownerId: Types.ObjectId;
  owner: string;
  grade: ProductGrade;
  condition: ProductCondition;
  /** Customer-facing description - the full write-up, good and bad points. */
  description?: I18nTextOptional;
  /** Internal-only notes; never rendered on the storefront. */
  notes?: I18nTextOptional;
  /** AI-written Facebook/Instagram copy, kept for the admin to reuse. Admin-only. */
  socialPost?: IProductSocialPost;
  stock: number;
  status: ProductStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface IProductSocialPost {
  facebookBody?: string;
  instagramCaption?: string;
  hashtags?: string[];
  generatedAt?: Date;
}

const productSocialPostSchema = new Schema<IProductSocialPost>(
  {
    facebookBody: { type: String },
    instagramCaption: { type: String },
    hashtags: { type: [String], default: undefined },
    generatedAt: { type: Date },
  },
  { _id: false },
);

const productImageSchema = new Schema<IProductImage>(
  {
    url: { type: String, required: true },
    key: { type: String, required: true },
    alt: { type: i18nTextOptionalSchema, default: {} },
    order: { type: Number, default: 0 },
  },
  { _id: false },
);

const productSizeSchema = new Schema<IProductSize>(
  {
    type: { type: String, enum: ["standard", "measurement", "custom"], required: true },
    standard: { type: String },
    measurements: {
      chest: { type: Number },
      length: { type: Number },
      sleeve: { type: Number },
      waist: { type: Number },
    },
    custom: { type: String },
  },
  { _id: false },
);

const productSchema = new Schema<IProduct>(
  {
    sku: { type: String, required: true, unique: true },
    slug: { type: String, required: true, unique: true },
    title: { type: i18nTextSchema, required: true },
    brand: { type: String },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", required: true },
    categoryPath: { type: i18nTextSchema, required: true },
    price: { type: Number, required: true },
    compareAtPrice: { type: Number },
    images: { type: [productImageSchema], default: [] },
    size: { type: productSizeSchema },
    colorId: { type: Schema.Types.ObjectId, ref: "Color" },
    color: { type: i18nTextSchema },
    ownerId: { type: Schema.Types.ObjectId, ref: "Owner", required: true },
    owner: { type: String, required: true },
    grade: { type: String, enum: ["T", "B", "M", "W", "O"], required: true },
    condition: { type: String, enum: ["Excellent", "Good", "Fair"], required: true },
    description: { type: i18nTextOptionalSchema },
    notes: { type: i18nTextOptionalSchema },
    // Excluded by default so storefront queries never ship it to shoppers;
    // admin reads opt in with .select("+socialPost").
    socialPost: { type: productSocialPostSchema, select: false },
    stock: { type: Number, required: true, default: 1 },
    status: {
      type: String,
      enum: ["DRAFT", "ACTIVE", "SOLD", "ARCHIVED"],
      default: "DRAFT",
    },
  },
  { timestamps: true },
);

productSchema.index({ status: 1, createdAt: -1 });
productSchema.index({ status: 1, categoryId: 1 });
// Text search index: title, brand, category path
productSchema.index({
  "title.en": "text",
  brand: "text",
  "categoryPath.en": "text",
});
// Filter + sort indexes
productSchema.index({ status: 1, price: 1 });
productSchema.index({ status: 1, "size.standard": 1 });
productSchema.index({ status: 1, condition: 1 });
productSchema.index({ status: 1, colorId: 1 });

// Dev-only: recompile the model when its schema changes. Mongoose caches models
// on the connection singleton, which survives Next.js HMR, so without this a
// schema edit would be masked until a full dev-server restart.
if (process.env.NODE_ENV !== "production" && mongoose.models.Product) {
  mongoose.deleteModel("Product");
}

export default mongoose.models.Product || mongoose.model<IProduct>("Product", productSchema);
