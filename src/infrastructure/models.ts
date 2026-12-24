import mongoose, { Schema } from "mongoose";

const HostSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true },
    name: { type: String, required: true },
    passwordHash: { type: String },
    tokenHash: { type: String, required: true, unique: true },
  },
  { timestamps: true },
);

const PurchaseSchema = new Schema(
  {
    hostId: { type: Schema.Types.ObjectId, ref: "Host", required: true },
    templateId: { type: String, required: true },
    price: { type: Number, required: true },
    coupon: { type: String, default: "" },
    razorpayOrderId: { type: String },
    razorpayPaymentId: { type: String },
  },
  { timestamps: true },
);
PurchaseSchema.index({ hostId: 1, templateId: 1 }, { unique: true });
PurchaseSchema.index({ razorpayPaymentId: 1 }, { unique: true, sparse: true });

const PendingPaymentSchema = new Schema(
  {
    hostId: { type: Schema.Types.ObjectId, ref: "Host", required: true },
    templateId: { type: String, required: true },
    razorpayOrderId: { type: String },
    amount: { type: Number, required: true },
    currency: { type: String, required: true, default: "INR" },
    coupon: { type: String, default: "" },
    status: {
      type: String,
      required: true,
      enum: ["opening", "awaiting-payment", "captured", "completed", "failed", "expired"],
    },
    expiresAt: { type: Date },
    finalizedAt: { type: Date },
  },
  { timestamps: true },
);
PendingPaymentSchema.index({ razorpayOrderId: 1 }, { unique: true, sparse: true });
PendingPaymentSchema.index(
  { hostId: 1, templateId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["opening", "awaiting-payment", "captured"] } } },
);
PendingPaymentSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const CouponSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    active: { type: Boolean, required: true, default: true },
    percent: { type: Number, required: true, min: 1, max: 100, default: 100 },
  },
  { timestamps: true },
);

const InviteSchema = new Schema(
  {
    hostId: { type: Schema.Types.ObjectId, ref: "Host", required: true },
    templateId: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    names: { type: String, required: true },
    title: { type: String, default: "" },
    date: { type: String, default: "" },
    status: { type: String, enum: ["draft", "live"], default: "live" },
    fields: { type: Schema.Types.Mixed, required: true },
    editor: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

const GreetingSchema = new Schema(
  {
    inviteId: { type: Schema.Types.ObjectId, ref: "Invite", required: true, index: true },
    name: { type: String, required: true },
    note: { type: String, default: "" },
    attending: { type: Boolean, required: true },
    guests: { type: Number, min: 1, max: 20 },
    functions: { type: [String], default: undefined },
    details: { type: String },
    kind: { type: String, enum: ["reply", "wish"], default: "reply" },
    approved: { type: Boolean, default: false },
    replyTokenHash: { type: String },
  },
  { timestamps: true },
);
GreetingSchema.index({ inviteId: 1, replyTokenHash: 1 }, { unique: true, sparse: true });

const FeedbackSchema = new Schema(
  {
    rating: { type: Number, required: true, min: 1, max: 5 },
    topic: { type: String, required: true, default: "general" },
    message: { type: String, default: "" },
    name: { type: String, default: "" },
    email: { type: String, default: "", lowercase: true },
    hostId: { type: Schema.Types.ObjectId, ref: "Host" },
  },
  { timestamps: true },
);

const MediaSchema = new Schema(
  {
    hostId: { type: Schema.Types.ObjectId, ref: "Host", required: true },
    filename: { type: String, required: true },
    mime: { type: String, required: true },
    data: { type: Buffer },
  },
  { timestamps: true },
);

const EventSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    label: { type: String, required: true },
    cardLabel: { type: String, required: true },
    detailLabel: { type: String, default: "" },
    namesLabel: { type: String, default: "" },
    hostsLabel: { type: String, default: "" },
    titleLabel: { type: String, default: "" },
  },
  { timestamps: true },
);

const CatalogStateSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    revision: { type: Number, required: true },
    contentHash: { type: String, default: "" },
  },
  { timestamps: true },
);

const TemplateSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    style: { type: String, required: true },
    price: { type: Number, required: true },
    free: { type: Boolean, required: true },
    events: { type: [String], required: true },
    tagline: { type: String, default: "" },
    description: { type: String, default: "" },
    asks: { type: Schema.Types.Mixed, required: true },
    meta: { type: Schema.Types.Mixed, default: null },
    samples: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

export const EventModel = mongoose.model("Event", EventSchema);
export const CatalogStateModel = mongoose.model("CatalogState", CatalogStateSchema);
export const TemplateModel = mongoose.model("Template", TemplateSchema);
export const HostModel = mongoose.model("Host", HostSchema);
export const PurchaseModel = mongoose.model("Purchase", PurchaseSchema);
export const PendingPaymentModel = mongoose.model("PendingPayment", PendingPaymentSchema);
export const CouponModel = mongoose.model("Coupon", CouponSchema);
export const InviteModel = mongoose.model("Invite", InviteSchema);
export const GreetingModel = mongoose.model("Greeting", GreetingSchema);
export const FeedbackModel = mongoose.model("Feedback", FeedbackSchema);
export const MediaModel = mongoose.model("Media", MediaSchema);
