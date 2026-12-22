const express = require("express");
const router = express.Router();
const multer = require("multer");
const { cloudinary, storage } = require("../cloudConfig");
const upload = multer({ storage });
const Listing = require("../Models/listing");
const Review = require("../Models/review");
const Booking = require("../Models/booking");
const User = require("../Models/user");
const wrapAsync = require("../utils/wrapAsync");
const ExpressError = require("../utils/ExpressError");
const { validateListing } = require("../utils/schemas");

// Authentication middleware
const isLoggedIn = (req, res, next) => {
  if (!req.isAuthenticated()) {
    req.session.redirectUrl = req.originalUrl;
    req.flash("error", "You must be logged in to host or manage a property!");
    return res.redirect("/login");
  }
  next();
};

// Authorization middleware (only the owner can edit or delete)
const isOwner = wrapAsync(async (req, res, next) => {
  let { id } = req.params;
  let listing = await Listing.findById(id);
  if (!listing) {
    req.flash("error", "Listing not found!");
    return res.redirect("/listings");
  }
  if (!listing.owner || !listing.owner.equals(req.user._id)) {
    req.flash("error", "You do not have permission to edit or delete this listing!");
    return res.redirect(`/listings/${id}`);
  }
  next();
});

const CATEGORY_KEYWORD_MAP = {
  Villas: "villa",
  Beachfront: "beach|coastal|ocean|sea|cove",
  Mountains: "mountain|chalet|himalaya|hill|manali|escape",
  "Infinity Pools": "pool|infinity",
  Resorts: "resort|glamping|camp",
  Penthouses: "penthouse|loft|suite|sky",
  "Boutique Stays": "boutique|heritage|haveli|cottage",
};

// Index: All listings with search, category, price range & sorting
router.get(
  "/",
  wrapAsync(async (req, res) => {
    const { search = "", category = "", minPrice = "", maxPrice = "", sort = "newest" } = req.query;
    const conditions = [];

    if (search && search.trim() !== "") {
      const s = search.trim();
      conditions.push({
        $or: [
          { title: { $regex: s, $options: "i" } },
          { location: { $regex: s, $options: "i" } },
          { country: { $regex: s, $options: "i" } },
          { description: { $regex: s, $options: "i" } },
          { category: { $regex: s, $options: "i" } },
        ],
      });
    }

    if (category && category.trim() !== "" && category !== "All") {
      const c = category.trim();
      const kw = CATEGORY_KEYWORD_MAP[c] || c;
      conditions.push({
        $or: [
          { category: c },
          { title: { $regex: kw, $options: "i" } },
          { description: { $regex: kw, $options: "i" } },
        ],
      });
    }

    const priceFilter = {};
    if (minPrice !== "" && !Number.isNaN(Number(minPrice))) {
      priceFilter.$gte = Number(minPrice);
    }
    if (maxPrice !== "" && !Number.isNaN(Number(maxPrice))) {
      priceFilter.$lte = Number(maxPrice);
    }
    if (Object.keys(priceFilter).length > 0) {
      conditions.push({ price: priceFilter });
    }

    const query = conditions.length > 0 ? { $and: conditions } : {};

    let sortSpec = { _id: -1 };
    if (sort === "price_asc") sortSpec = { price: 1 };
    if (sort === "price_desc") sortSpec = { price: -1 };

    let listings = [];
    try {
      listings = await Listing.find(query).populate("owner").populate("reviews").sort(sortSpec);
      if (sort === "rating_desc") {
        listings.sort((a, b) => {
          const avgA = a.reviews && a.reviews.length
            ? a.reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / a.reviews.length
            : 0;
          const avgB = b.reviews && b.reviews.length
            ? b.reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / b.reviews.length
            : 0;
          return avgB - avgA;
        });
      }
    } catch (e) {
      listings = [];
    }

    res.render("listings/listings.ejs", {
      listings,
      search,
      category,
      minPrice,
      maxPrice,
      sort,
      categories: Listing.CATEGORIES,
    });
  }),
);

// New: Render host form (Requires Login)
router.get("/host", isLoggedIn, (req, res) => {
  res.render("listings/host.ejs", { categories: Listing.CATEGORIES });
});

// Create: Add new listing (Requires Login & Attaches Current User as Owner)
router.post(
  "/",
  isLoggedIn,
  upload.single("imageFile"),
  validateListing,
  wrapAsync(async (req, res) => {
    const listingData = { ...(req.body.listing || {}) };
    if (req.file && req.file.path) {
      listingData.image = req.file.path;
      listingData.imageFilename = req.file.filename || "";
    }
    if (!listingData.category) {
      listingData.category = "Boutique Stays";
    }
    const newListing = new Listing(listingData);
    newListing.owner = req.user._id;
    await newListing.save();
    req.flash("success", "Listing successfully created!");
    res.redirect(`/listings/${newListing._id}`);
  }),
);

// Toggle Wishlist / Saved Stay (AJAX-friendly)
router.post(
  "/:id/wishlist",
  wrapAsync(async (req, res) => {
    const wantsJson = req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"));
    if (!req.isAuthenticated()) {
      if (wantsJson) {
        return res.status(401).json({ error: "Please log in to save stays.", loginUrl: "/login" });
      }
      req.session.redirectUrl = `/listings/${req.params.id}`;
      req.flash("error", "Please log in to save stays!");
      return res.redirect("/login");
    }

    const { id } = req.params;
    const listing = await Listing.findById(id);
    if (!listing) {
      if (wantsJson) return res.status(404).json({ error: "Listing not found" });
      req.flash("error", "Listing not found!");
      return res.redirect("/listings");
    }

    const user = await User.findById(req.user._id);
    const alreadySaved = user.wishlist.some((item) => item.equals(listing._id));

    if (alreadySaved) {
      await User.findByIdAndUpdate(req.user._id, { $pull: { wishlist: listing._id } });
    } else {
      await User.findByIdAndUpdate(req.user._id, { $addToSet: { wishlist: listing._id } });
    }

    const liked = !alreadySaved;
    if (wantsJson) {
      return res.json({
        liked,
        count: liked ? user.wishlist.length + 1 : Math.max(0, user.wishlist.length - 1),
      });
    }

    req.flash("success", liked ? "Saved to your wishlist!" : "Removed from wishlist.");
    res.redirect(req.get("Referrer") || `/listings/${id}`);
  }),
);

// Show: Listing details
router.get(
  "/:id",
  wrapAsync(async (req, res, next) => {
    let { id } = req.params;
    const listing = await Listing.findById(id)
      .populate({
        path: "reviews",
        populate: { path: "author" },
      })
      .populate("owner");
    if (!listing) {
      return next(new ExpressError(404, "Listing Not Found"));
    }

    const reviewCount = listing.reviews ? listing.reviews.length : 0;
    const avgRating =
      reviewCount > 0
        ? (listing.reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / reviewCount).toFixed(2)
        : null;

    const isWishlisted = Boolean(
      req.user && Array.isArray(req.user.wishlist) && req.user.wishlist.some((w) => w.equals(listing._id)),
    );

    res.render("listings/show.ejs", { listing, avgRating, reviewCount, isWishlisted });
  }),
);

// Edit: Render edit form (Requires Login & Ownership)
router.get(
  "/:id/edit",
  isLoggedIn,
  isOwner,
  wrapAsync(async (req, res, next) => {
    let { id } = req.params;
    const listing = await Listing.findById(id);
    if (!listing) {
      return next(new ExpressError(404, "Listing Not Found"));
    }
    res.render("listings/edit.ejs", { listing, categories: Listing.CATEGORIES });
  }),
);

// Update: Save edited listing (Requires Login & Ownership + Cloudinary cleanup)
router.patch(
  "/:id",
  isLoggedIn,
  isOwner,
  upload.single("imageFile"),
  validateListing,
  wrapAsync(async (req, res) => {
    let { id } = req.params;
    const existing = await Listing.findById(id);
    const listingData = { ...(req.body.listing || {}) };

    if (req.file && req.file.path) {
      if (existing && existing.imageFilename) {
        try {
          await cloudinary.uploader.destroy(existing.imageFilename);
        } catch (err) {
          console.log("Cloudinary cleanup warning:", err.message);
        }
      }
      listingData.image = req.file.path;
      listingData.imageFilename = req.file.filename || "";
    } else if (!listingData.image || listingData.image.trim() === "") {
      delete listingData.image;
    } else if (existing && listingData.image !== existing.image) {
      if (existing.imageFilename) {
        try {
          await cloudinary.uploader.destroy(existing.imageFilename);
        } catch (err) {
          console.log("Cloudinary cleanup warning:", err.message);
        }
        listingData.imageFilename = "";
      }
    }

    await Listing.findByIdAndUpdate(id, listingData);
    req.flash("success", "Listing updated successfully!");
    res.redirect(`/listings/${id}`);
  }),
);

// Delete: Remove listing (Requires Login & Ownership + Cloudinary & cascade cleanup)
router.delete(
  "/:id",
  isLoggedIn,
  isOwner,
  wrapAsync(async (req, res) => {
    let { id } = req.params;
    const listing = await Listing.findById(id);
    if (listing) {
      if (listing.imageFilename) {
        try {
          await cloudinary.uploader.destroy(listing.imageFilename);
        } catch (err) {
          console.log("Cloudinary delete warning:", err.message);
        }
      }
      if (listing.reviews && listing.reviews.length > 0) {
        await Review.deleteMany({ _id: { $in: listing.reviews } });
      }
      await Booking.deleteMany({ listing: listing._id });
      await User.updateMany({ wishlist: listing._id }, { $pull: { wishlist: listing._id } });
      await Listing.findByIdAndDelete(id);
    }
    req.flash("success", "Listing successfully deleted!");
    res.redirect("/listings");
  }),
);

module.exports = router;
