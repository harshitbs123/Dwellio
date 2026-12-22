const Joi = require("joi");

const CATEGORIES = [
  "Villas",
  "Beachfront",
  "Mountains",
  "Infinity Pools",
  "Resorts",
  "Penthouses",
  "Boutique Stays",
];

const listingSchema = Joi.object({
  listing: Joi.object({
    title: Joi.string().trim().min(2).max(120).required().messages({
      "string.empty": "Property title is required.",
      "string.min": "Property title must be at least 2 characters.",
    }),
    description: Joi.string().trim().min(5).max(3000).required().messages({
      "string.empty": "Property description is required.",
      "string.min": "Description must be at least 5 characters.",
    }),
    location: Joi.string().trim().min(2).max(200).required().messages({
      "string.empty": "Location is required.",
    }),
    country: Joi.string().trim().min(2).max(100).required().messages({
      "string.empty": "Country is required.",
    }),
    price: Joi.number().min(500).max(10000000).required().messages({
      "number.base": "Nightly price must be a valid number.",
      "number.min": "Nightly price must be at least ₹500.",
    }),
    image: Joi.string().uri().allow("", null).messages({
      "string.uri": "Cover image must be a valid URL.",
    }),
    category: Joi.string()
      .valid(...CATEGORIES)
      .allow("", null),
  }).required(),
});

const reviewSchema = Joi.object({
  review: Joi.object({
    name: Joi.string().trim().max(80).allow("", null),
    description: Joi.string().trim().min(2).max(1500).required().messages({
      "string.empty": "Review comment is required.",
    }),
    rating: Joi.number().integer().min(1).max(5).required().messages({
      "number.min": "Rating must be between 1 and 5.",
      "number.max": "Rating must be between 1 and 5.",
    }),
  }).required(),
});

const bookingSchema = Joi.object({
  booking: Joi.object({
    checkIn: Joi.date().iso().required().messages({
      "date.base": "Please select a valid check-in date.",
    }),
    checkOut: Joi.date().iso().greater(Joi.ref("checkIn")).required().messages({
      "date.greater": "Checkout date must be after check-in date.",
    }),
    guests: Joi.number().integer().min(1).max(16).required().messages({
      "number.min": "At least 1 guest is required.",
      "number.max": "Maximum 16 guests allowed.",
    }),
  }).required(),
});

function buildValidator(schema, fallbackRedirect) {
  return (req, res, next) => {
    const { error } = schema.validate(req.body, { abortEarly: true });
    if (error) {
      const msg = error.details.map((el) => el.message).join(", ");
      req.flash("error", msg);
      const backUrl = req.get("Referrer") || fallbackRedirect || "/";
      return res.redirect(backUrl);
    }
    next();
  };
}

module.exports = {
  CATEGORIES,
  listingSchema,
  reviewSchema,
  bookingSchema,
  validateListing: buildValidator(listingSchema, "/listings"),
  validateReview: buildValidator(reviewSchema, "/listings"),
  validateBooking: buildValidator(bookingSchema, "/listings"),
};
