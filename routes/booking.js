const express = require("express");
const router = express.Router();
const Listing = require("../Models/listing");
const Booking = require("../Models/booking");
const wrapAsync = require("../utils/wrapAsync");
const ExpressError = require("../utils/ExpressError");
const { validateBooking } = require("../utils/schemas");

const isLoggedIn = (req, res, next) => {
  if (!req.isAuthenticated()) {
    req.session.redirectUrl = req.originalUrl;
    req.flash("error", "Please log in to book a stay or view your trips!");
    return res.redirect("/login");
  }
  next();
};

// Create Booking
router.post(
  "/listings/:id/bookings",
  isLoggedIn,
  validateBooking,
  wrapAsync(async (req, res, next) => {
    const { id } = req.params;
    const listing = await Listing.findById(id);
    if (!listing) {
      return next(new ExpressError(404, "Listing Not Found"));
    }

    if (listing.owner && listing.owner.equals(req.user._id)) {
      req.flash("error", "You cannot reserve your own hosted property.");
      return res.redirect(`/listings/${id}`);
    }

    const { checkIn, checkOut, guests } = req.body.booking;
    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    if (checkInDate < todayStart) {
      req.flash("error", "Check-in date cannot be in the past.");
      return res.redirect(`/listings/${id}`);
    }

    const nights = Math.ceil((checkOutDate - checkInDate) / (1000 * 60 * 60 * 24));
    if (nights < 1) {
      req.flash("error", "Minimum stay is 1 night.");
      return res.redirect(`/listings/${id}`);
    }

    // Prevent overlapping confirmed reservations
    const conflict = await Booking.findOne({
      listing: listing._id,
      status: "confirmed",
      checkIn: { $lt: checkOutDate },
      checkOut: { $gt: checkInDate },
    });

    if (conflict) {
      req.flash("error", "Those dates are already reserved. Please pick different dates.");
      return res.redirect(`/listings/${id}`);
    }

    const nightlyPrice = Number(listing.price) || 0;
    const cleaningFee = 1200;
    const serviceFee = Math.round(nightlyPrice * nights * 0.1);
    const totalPrice = nightlyPrice * nights + cleaningFee + serviceFee;

    const booking = new Booking({
      listing: listing._id,
      guest: req.user._id,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      guests: Number(guests) || 2,
      nights,
      nightlyPrice,
      cleaningFee,
      serviceFee,
      totalPrice,
      status: "confirmed",
    });

    await booking.save();
    req.flash("success", `Stay reserved at ${listing.title} for ${nights} night${nights > 1 ? "s" : ""}!`);
    res.redirect("/bookings");
  }),
);

// My Trips & Host Reservations Dashboard
router.get(
  "/bookings",
  isLoggedIn,
  wrapAsync(async (req, res) => {
    const myTrips = await Booking.find({ guest: req.user._id })
      .populate({
        path: "listing",
        populate: { path: "owner" },
      })
      .sort({ createdAt: -1 });

    const myListings = await Listing.find({ owner: req.user._id }).select("_id");
    const myListingIds = myListings.map((l) => l._id);

    const hostReservations =
      myListingIds.length > 0
        ? await Booking.find({ listing: { $in: myListingIds } })
            .populate("listing")
            .populate("guest")
            .sort({ createdAt: -1 })
        : [];

    res.render("listings/bookings.ejs", { myTrips, hostReservations });
  }),
);

// Cancel Booking (Guest or Listing Owner)
router.patch(
  "/bookings/:bookingId/cancel",
  isLoggedIn,
  wrapAsync(async (req, res) => {
    const { bookingId } = req.params;
    const booking = await Booking.findById(bookingId).populate("listing");

    if (!booking) {
      req.flash("error", "Booking not found.");
      return res.redirect("/bookings");
    }

    const isGuest = booking.guest && booking.guest.equals(req.user._id);
    const isHost = booking.listing && booking.listing.owner && booking.listing.owner.equals(req.user._id);

    if (!isGuest && !isHost) {
      req.flash("error", "You do not have permission to cancel this reservation.");
      return res.redirect("/bookings");
    }

    booking.status = "cancelled";
    await booking.save();

    req.flash("success", "Reservation cancelled.");
    res.redirect("/bookings");
  }),
);

module.exports = router;
