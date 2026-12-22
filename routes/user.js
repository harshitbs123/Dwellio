const express = require("express");
const passport = require("passport");
const multer = require("multer");
const { cloudinary, storage } = require("../cloudConfig");
const upload = multer({ storage });
const router = express.Router();
const User = require("../Models/user");
const Listing = require("../Models/listing");
const Booking = require("../Models/booking");
const wrapAsync = require("../utils/wrapAsync");

const isLoggedIn = (req, res, next) => {
  if (!req.isAuthenticated()) {
    req.session.redirectUrl = req.originalUrl;
    req.flash("error", "Please log in to view this page!");
    return res.redirect("/login");
  }
  next();
};

// Middleware to preserve the URL user wanted before being sent to login
const saveRedirectUrl = (req, res, next) => {
  if (req.session.redirectUrl) {
    res.locals.redirectUrl = req.session.redirectUrl;
  }
  next();
};

router.get("/signup", (req, res) => {
  if (req.isAuthenticated()) {
    req.flash("error", "You are already logged in!");
    res.redirect("/listings");
  } else res.render("users/signup.ejs");
});

router.get("/login", (req, res) => {
  if (req.isAuthenticated()) {
    req.flash("error", "You are already logged in!");
    res.redirect("/listings");
  } else res.render("users/login.ejs");
});

router.post("/signup", async (req, res, next) => {
  try {
    const { username, email, password } = req.body;

    const user = new User({
      username,
      email,
    });

    const registeredUser = await User.register(user, password);

    req.login(registeredUser, (err) => {
      if (err) {
        req.flash("error", err.message);
        return next(err);
      }
      req.flash("success", "Welcome to Dwellio!");
      let redirectUrl = req.session.redirectUrl || "/listings";
      delete req.session.redirectUrl;
      res.redirect(redirectUrl);
    });
  } catch (err) {
    req.flash("error", err.message);
    res.redirect("/signup");
  }
});

router.post(
  "/login",
  saveRedirectUrl,
  passport.authenticate("local", {
    failureRedirect: "/login",
    failureFlash: true,
  }),
  (req, res) => {
    req.flash("success", `Welcome back, ${req.user.username}!`);
    let redirectUrl = res.locals.redirectUrl || "/listings";
    res.redirect(redirectUrl);
  },
);

router.get("/logout", (req, res, next) => {
  req.logout((err) => {
    if (err) {
      return next(err);
    }
    req.flash("success", "You have logged out successfully!");
    res.redirect("/listings");
  });
});

// Wishlist / Saved Stays
router.get(
  "/wishlist",
  isLoggedIn,
  wrapAsync(async (req, res) => {
    const user = await User.findById(req.user._id).populate({
      path: "wishlist",
      populate: [{ path: "owner" }, { path: "reviews" }],
    });
    const savedListings = (user && user.wishlist) ? user.wishlist.filter(Boolean) : [];
    res.render("listings/wishlist.ejs", { listings: savedListings });
  }),
);

// User Profile & Host Dashboard
router.get(
  "/profile",
  isLoggedIn,
  wrapAsync(async (req, res) => {
    const myListings = await Listing.find({ owner: req.user._id }).populate("reviews").sort({ _id: -1 });
    const myTripsCount = await Booking.countDocuments({ guest: req.user._id, status: "confirmed" });
    const myListingIds = myListings.map((l) => l._id);
    const hostBookingsCount =
      myListingIds.length > 0
        ? await Booking.countDocuments({ listing: { $in: myListingIds }, status: "confirmed" })
        : 0;

    res.render("users/profile.ejs", {
      profileUser: req.user,
      myListings,
      myTripsCount,
      hostBookingsCount,
    });
  }),
);

// Update Profile Bio & Avatar (Cloudinary)
router.post(
  "/profile",
  isLoggedIn,
  upload.single("avatarFile"),
  wrapAsync(async (req, res) => {
    const user = await User.findById(req.user._id);
    const updateData = {
      bio: req.body.bio ? String(req.body.bio).trim().slice(0, 300) : "",
    };

    if (req.file && req.file.path) {
      if (user && user.avatarFilename) {
        try {
          await cloudinary.uploader.destroy(user.avatarFilename);
        } catch (err) {
          console.log("Cloudinary avatar cleanup warning:", err.message);
        }
      }
      updateData.avatar = req.file.path;
      updateData.avatarFilename = req.file.filename || "";
    }

    await User.findByIdAndUpdate(req.user._id, updateData);
    req.flash("success", "Profile updated successfully!");
    res.redirect("/profile");
  }),
);

module.exports = router;
