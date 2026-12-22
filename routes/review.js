const express = require("express");
const router = express.Router({ mergeParams: true });
const Listing = require("../Models/listing");
const Review = require("../Models/review");
const wrapAsync = require("../utils/wrapAsync");
const ExpressError = require("../utils/ExpressError");
const { validateReview } = require("../utils/schemas");

const isLoggedIn = (req, res, next) => {
  if (!req.isAuthenticated()) {
    req.session.redirectUrl = `/listings/${req.params.id}`;
    req.flash("error", "You must be logged in to post or manage a review!");
    return res.redirect("/login");
  }
  next();
};

const isReviewAuthor = wrapAsync(async (req, res, next) => {
  const { id, reviewId } = req.params;
  const review = await Review.findById(reviewId);
  if (!review) {
    req.flash("error", "Review not found!");
    return res.redirect(`/listings/${id}`);
  }
  if (!review.author || !review.author.equals(req.user._id)) {
    req.flash("error", "You can only delete your own reviews!");
    return res.redirect(`/listings/${id}`);
  }
  next();
});

// Create Review: Add review to listing
router.post(
  "/",
  isLoggedIn,
  validateReview,
  wrapAsync(async (req, res, next) => {
    const { id } = req.params;
    const listing = await Listing.findById(id);

    if (!listing) {
      return next(new ExpressError(404, "Listing Not Found"));
    }

    const reviewData = { ...(req.body.review || {}) };
    if (!reviewData.name || reviewData.name.trim() === "") {
      reviewData.name = req.user.username;
    }

    const newReview = new Review(reviewData);
    newReview.author = req.user._id;
    listing.reviews.push(newReview);

    await newReview.save();
    await listing.save();

    req.flash("success", "Review successfully added!");
    res.redirect(`/listings/${id}`);
  }),
);

// Delete Review: Remove review from listing (Author only)
router.delete(
  "/:reviewId",
  isLoggedIn,
  isReviewAuthor,
  wrapAsync(async (req, res) => {
    const { id, reviewId } = req.params;

    await Listing.findByIdAndUpdate(id, { $pull: { reviews: reviewId } });
    await Review.findByIdAndDelete(reviewId);

    req.flash("success", "Review deleted successfully!");
    res.redirect(`/listings/${id}`);
  }),
);

module.exports = router;
