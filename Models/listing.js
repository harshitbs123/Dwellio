const mongoose = require("mongoose");

const LISTING_CATEGORIES = [
  "Villas",
  "Beachfront",
  "Mountains",
  "Infinity Pools",
  "Resorts",
  "Penthouses",
  "Boutique Stays",
];

const listSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    image: {
      type: String,
      default:
        "https://www.dellaresorts.com/new-images/new-camp-della-exterior-v4.webp",
      set: (v) =>
        v === ""
          ? "https://www.dellaresorts.com/new-images/new-camp-della-exterior-v4.webp"
          : v,
    },
    imageFilename: {
      type: String,
      default: "",
    },
    category: {
      type: String,
      enum: LISTING_CATEGORIES,
      default: "Boutique Stays",
    },
    price: Number,
    location: {
      type: String,
      required: true,
    },
    country: {
      type: String,
      required: true,
    },
    reviews: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Review",
      },
    ],
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { collection: "lists" },
);

const Listing = mongoose.models.List || mongoose.model("List", listSchema);
Listing.CATEGORIES = LISTING_CATEGORIES;

module.exports = Listing;
