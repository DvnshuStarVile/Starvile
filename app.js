
"use strict";

/*
  STARVILE — SUPABASE VERSION
  Registration, email confirmation, profile editing,
  citizen card rendering, and PNG export.

  Requires:
  - supabase.js loaded before this file
  - Existing StarVile database tables and policies
  - A Storage bucket and policies before portrait uploads
*/

const CITY_NAMES = {
  CIV: "Civitas",
  LYR: "Lyra",
  VES: "Vesper",
  SOL: "Solace"
};

const MAX_PORTRAIT_SIZE = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

function getClient() {
  if (typeof supabaseClient === "undefined") {
    throw new Error(
      "Supabase is not loaded. Check supabase.js and the script order in your HTML."
    );
  }
  return supabaseClient;
}

function showMessage(element, message, type = "") {
  if (!element) return;

  element.textContent = message;
  element.className = "status-message visible";

  if (type) element.classList.add(type);
}

function normalizeUsername(value) {
  return value.trim().replace(/^@+/, "");
}

function cityName(code) {
  return CITY_NAMES[code] || "Unknown";
}

function formatError(error) {
  console.error("StarVile:", error);
  return error?.message || "Something went wrong. Please try again.";
}

async function getCurrentUser() {
  const client = getClient();
  const { data, error } = await client.auth.getUser();

  if (error) throw error;
  return data.user;
}

/* ------------------------------------------
   REGISTRATION
------------------------------------------ */

function setupRegistration() {
  const form = document.getElementById("citizenForm");
  if (!form) return;

  const message = document.getElementById("formMessage");
  const button = document.getElementById("submitButton");

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (button.disabled) return;

    const displayName =
      document.getElementById("displayName").value.trim();

    const socialUsername = normalizeUsername(
      document.getElementById("socialUsername").value
    );

    const homeCity = document.getElementById("homeCity").value;
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const portrait = document.getElementById("portrait").files[0];

    if (!displayName || !socialUsername || !homeCity || !email || !password) {
      showMessage(message, "Please complete all required fields.", "error");
      return;
    }

    if (!Object.prototype.hasOwnProperty.call(CITY_NAMES, homeCity)) {
      showMessage(message, "Please choose a valid StarVile city.", "error");
      return;
    }

    if (password.length < 8) {
      showMessage(message, "Your password must contain at least 8 characters.", "error");
      return;
    }

    if (!portrait) {
      showMessage(message, "Please choose a portrait.", "error");
      return;
    }

    if (!ALLOWED_IMAGE_TYPES.includes(portrait.type)) {
      showMessage(message, "Use a PNG, JPG, JPEG, or WEBP image.", "error");
      return;
    }

    if (portrait.size > MAX_PORTRAIT_SIZE) {
      showMessage(message, "Your portrait must be 5 MB or smaller.", "error");
      return;
    }

    button.disabled = true;
    button.textContent = "Creating account…";

    try {
      const client = getClient();

      /*
        The database trigger creates the citizen profile and permanent ID
        from these metadata fields. Do not insert the profile a second time.
      */
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin + "/login.html",
          data: {
            display_name: displayName,
            social_username: "@" + socialUsername,
            home_city: homeCity
          }
        }
      });

      if (error) throw error;

      if (!data.user) {
        throw new Error("Supabase did not return an account. Please try again.");
      }

      /*
        With email confirmation enabled, a session may not exist yet.
        We do not attempt a protected portrait upload here.
      */
      form.reset();

      showMessage(
        message,
        "Account created! Check your email and confirm your address. Then sign in to StarVile to finish setting up your portrait and citizenship card.",
        "success"
      );

      button.textContent = "Account created";
    } catch (error) {
      showMessage(message, formatError(error), "error");
      button.disabled = false;
      button.textContent = "Create citizenship ↗";
    }
  });
}

/* ------------------------------------------
   LOGIN
------------------------------------------ */

function setupLogin() {
  const form = document.getElementById("loginForm");
  if (!form) return;

  const message = document.getElementById("loginMessage");
  const button = document.getElementById("loginButton");

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (button) {
      button.disabled = true;
      button.textContent = "Signing in…";
    }

    try {
      const client = getClient();
      const email = document.getElementById("loginEmail").value.trim();
      const password = document.getElementById("loginPassword").value;

      const { data, error } = await client.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      if (!data.session) {
        throw new Error("No session was created. Confirm your email and try again.");
      }

      window.location.href = "profile.html";
    } catch (error) {
      showMessage(message, formatError(error), "error");
      if (button) {
        button.disabled = false;
        button.textContent = "Log in";
      }
    }
  });
}

function setupForgotPassword() {
  const button = document.getElementById("forgotPasswordButton");
  if (!button) return;

  button.addEventListener("click", async () => {
    const email = document.getElementById("loginEmail").value.trim();
    const message = document.getElementById("loginMessage");
    const client = getClient();

    if (!email) {
      message.textContent = "Enter your email address first.";
      return;
    }

    button.disabled = true;
    message.textContent = "Sending recovery email...";

    try {
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + "/reset-password.html"
      });

      if (error) throw error;

      message.textContent =
        "If an account exists, a recovery email has been requested. Check your inbox.";
    } catch (error) {
      console.error("Password recovery request failed:", error);
      message.textContent =
        error.message || "Could not send recovery email. Please try again later.";
    } finally {
      button.disabled = false;
    }
  });
}


/* ------------------------------------------
   PROFILE AND CITIZENSHIP CARD
------------------------------------------ */

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value ?? "";
}

function renderCitizenCard(profile) {
  // Safety check
  if (!profile) {
    console.warn("renderCitizenCard called with no profile");
    return;
  }

  // Update text fields
  setText("cardName", profile.display_name || "Unknown");
  setText("cardId", profile.citizen_id || "Pending");
  setText("cardCity", cityName(profile.home_city));
  setText("cardSocial", profile.social_username || "—");

  // Add city class for accent colors (optional but nice)
  const card = document.getElementById("citizenCard");
  if (card) {
    card.classList.remove("city-civ", "city-lyr", "city-ves", "city-sol");
    if (profile.home_city) {
      card.classList.add("city-" + profile.home_city.toLowerCase());
    }
  }

  // Handle portrait
  const photoBox = document.getElementById("cardPhoto");
  if (photoBox) {
    photoBox.replaceChildren(); // clear previous content

    if (profile.portrait_url) {
      const image = document.createElement("img");
      image.src = profile.portrait_url;
      image.alt = "Citizen portrait";
      photoBox.appendChild(image);
    } else {
      const placeholder = document.createElement("span");
      placeholder.className = "sv-photo-placeholder";
      placeholder.textContent = "✦";
      photoBox.appendChild(placeholder);
    }
  }

  // Show the card section
  const section = document.getElementById("createdCardSection");
  if (section) {
    section.classList.remove("hidden");
  }
}

async function loadProfile() {
  const profileArea = document.getElementById("profileArea");
  if (!profileArea) return;

  const message = document.getElementById("profileMessage");

  try {
    const client = getClient();
    const user = await getCurrentUser();

    if (!user) {
      window.location.href = "login.html";
      return;
    }

    const { data: profile, error } = await client
      .from("citizen_profiles")
      .select("user_id, citizen_id, display_name, social_username, home_city, email, portrait_path, status, special_designation, special_approval")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) throw error;

    if (!profile) {
      throw new Error(
        "Your citizen profile was not found. Contact StarVile administration."
      );
    }

    if (profile.status !== "active") {
      await client.auth.signOut();
      throw new Error("This citizenship is not currently active.");
    }

    const { data: portraitData } = profile.portrait_path
      ? await client.storage
          .from("citizen-portraits")
          .createSignedUrl(profile.portrait_path, 300)
      : { data: null };

    const cardProfile = {
      ...profile,
      portrait_url: portraitData?.signedUrl || null
    };

    renderCitizenCard(cardProfile);

    const nameInput = document.getElementById("editDisplayName");
    const usernameInput = document.getElementById("editSocialUsername");
    const cityInput = document.getElementById("editHomeCity");
    const emailInput = document.getElementById("editEmail");

    if (nameInput) nameInput.value = profile.display_name;
    if (usernameInput) usernameInput.value = profile.social_username;
    if (cityInput) cityInput.value = profile.home_city;
    if (emailInput) emailInput.value = profile.email || user.email || "";

    setText("profileCitizenId", profile.citizen_id);
    setText("profileStatus", profile.status);
  } catch (error) {
    showMessage(message, formatError(error), "error");
  }
}

/* ------------------------------------------
   EDIT PROFILE
------------------------------------------ */

function setupProfileEditing() {
  const form = document.getElementById("editProfileForm");
  if (!form) return;

  const message = document.getElementById("profileMessage");
  const button = document.getElementById("saveProfileButton");

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (button) button.disabled = true;

    try {
      const client = getClient();
      const user = await getCurrentUser();

      if (!user) throw new Error("Please log in again.");

      const displayName =
        document.getElementById("editDisplayName").value.trim();

      const socialUsername = normalizeUsername(
        document.getElementById("editSocialUsername").value
      );

      const homeCity = document.getElementById("editHomeCity").value;
      const email = document.getElementById("editEmail").value.trim();

      if (!displayName || !socialUsername || !homeCity) {
        throw new Error("Name, username, and city are required.");
      }

      if (!Object.prototype.hasOwnProperty.call(CITY_NAMES, homeCity)) {
        throw new Error("Please choose a valid city.");
      }

      /*
        This updates only editable fields.
        Permanent ID, status and special approval are not sent.
      */
      const { error } = await client
        .from("citizen_profiles")
        .update({
          display_name: displayName,
          social_username: "@" + socialUsername,
          home_city: homeCity,
          email: email || null,
          updated_at: new Date().toISOString()
        })
        .eq("user_id", user.id);

      if (error) throw error;

      /*
        Email changes must be handled by Supabase Auth separately.
        This profile field does not change the account's login email.
      */
      showMessage(
        message,
        "Profile details saved. Your citizenship ID has not changed. Changing this profile email does not change your login email.",
        "success"
      );

      await loadProfile();
    } catch (error) {
      showMessage(message, formatError(error), "error");
    } finally {
      if (button) button.disabled = false;
    }
  });
}

/* ------------------------------------------
   PORTRAIT UPLOAD
------------------------------------------ */
function setupPortraitUpload() {
  const form = document.getElementById("portraitUploadForm");

  if (!form) return;

  const fileInput = document.getElementById("profilePortrait");
  const editor = document.getElementById("portraitEditor");
  const image = document.getElementById("portraitCropImage");

  const saveButton = document.getElementById("savePortraitButton");
  const cancelButton = document.getElementById("cancelPortraitButton");

  const message = document.getElementById("profileMessage");

  const zoomInButton = document.getElementById("zoomPortraitIn");
  const zoomOutButton = document.getElementById("zoomPortraitOut");

  const rotateLeftButton = document.getElementById("rotatePortraitLeft");
  const rotateRightButton = document.getElementById("rotatePortraitRight");

  const resetButton = document.getElementById("resetPortraitCrop");

  let cropper = null;
  let currentObjectURL = null;

  /* ------------------------------------------
     CLEAN UP EDITOR
  ------------------------------------------ */

  function closeEditor() {
    if (cropper) {
      cropper.destroy();
      cropper = null;
    }

    if (currentObjectURL) {
      URL.revokeObjectURL(currentObjectURL);
      currentObjectURL = null;
    }

    image.removeAttribute("src");

    editor.classList.add("hidden");

    saveButton.disabled = true;
    cancelButton.hidden = true;

    fileInput.value = "";
  }

  /* ------------------------------------------
     SELECT IMAGE
  ------------------------------------------ */

  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];

    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      showMessage(
        message,
        "Use a PNG, JPG, JPEG, or WEBP image.",
        "error"
      );

      fileInput.value = "";
      return;
    }

    if (file.size > MAX_PORTRAIT_SIZE) {
      showMessage(
        message,
        "Your portrait must be 5 MB or smaller.",
        "error"
      );

      fileInput.value = "";
      return;
    }

    if (typeof Cropper === "undefined") {
      showMessage(
        message,
        "The portrait editor could not load. Please refresh the page.",
        "error"
      );

      fileInput.value = "";
      return;
    }

    if (cropper) {
      cropper.destroy();
      cropper = null;
    }

    if (currentObjectURL) {
      URL.revokeObjectURL(currentObjectURL);
    }

    currentObjectURL = URL.createObjectURL(file);

    saveButton.disabled = true;
    cancelButton.hidden = false;

    editor.classList.remove("hidden");

    image.onload = () => {
      cropper = new Cropper(image, {
        aspectRatio: 1,

        viewMode: 1,

        dragMode: "move",

        autoCropArea: 0.85,

        responsive: true,

        restore: false,

        guides: true,

        center: true,

        highlight: false,

        background: false,

        movable: true,

        zoomable: true,

        zoomOnTouch: true,

        zoomOnWheel: true,

        rotatable: true,

        scalable: false,

        cropBoxMovable: true,

        cropBoxResizable: true,

        toggleDragModeOnDblclick: false,

        ready() {
          saveButton.disabled = false;

          showMessage(
            message,
            "Portrait ready! Adjust it and save when you're happy with the framing.",
            "success"
          );
        }
      });
    };

    image.onerror = () => {
      showMessage(
        message,
        "This image could not be opened. Try another image.",
        "error"
      );

      closeEditor();
    };

    image.src = currentObjectURL;
  });

  /* ------------------------------------------
     ZOOM CONTROLS
  ------------------------------------------ */

  zoomInButton.addEventListener("click", () => {
    if (cropper) {
      cropper.zoom(0.1);
    }
  });

  zoomOutButton.addEventListener("click", () => {
    if (cropper) {
      cropper.zoom(-0.1);
    }
  });

  /* ------------------------------------------
     ROTATION CONTROLS
  ------------------------------------------ */

  rotateLeftButton.addEventListener("click", () => {
    if (cropper) {
      cropper.rotate(-90);
    }
  });

  rotateRightButton.addEventListener("click", () => {
    if (cropper) {
      cropper.rotate(90);
    }
  });

  /* ------------------------------------------
     RESET
  ------------------------------------------ */

  resetButton.addEventListener("click", () => {
    if (cropper) {
      cropper.reset();
    }
  });

  /* ------------------------------------------
     CANCEL
  ------------------------------------------ */

  cancelButton.addEventListener("click", () => {
    closeEditor();

    showMessage(
      message,
      "Portrait editing cancelled.",
      ""
    );
  });

  /* ------------------------------------------
     SAVE CROPPED PORTRAIT
  ------------------------------------------ */

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (!cropper) {
      showMessage(
        message,
        "Choose and adjust a portrait first.",
        "error"
      );

      return;
    }

    if (saveButton.disabled) return;

    saveButton.disabled = true;
    saveButton.textContent = "Saving portrait...";

    try {
      const client = getClient();
      const user = await getCurrentUser();

      if (!user) {
        throw new Error("Please log in again.");
      }

      /*
        Generate a square 512 x 512 image
        using the crop selected by the user.
      */

      const canvas = cropper.getCroppedCanvas({
        width: 512,
        height: 512,

        imageSmoothingEnabled: true,
        imageSmoothingQuality: "high"
      });

      if (!canvas) {
        throw new Error("Could not generate the cropped portrait.");
      }

      /*
        Convert the crop into a JPEG Blob.
      */

      const croppedBlob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          blob => {
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error("Could not process the portrait."));
            }
          },
          "image/jpeg",
          0.92
        );
      });

      /*
        Always upload the final cropped image.
        The original photo is never uploaded here.
      */

      const path = user.id + "/portrait.jpg";

      const { error: uploadError } = await client.storage
        .from("citizen-portraits")
        .upload(path, croppedBlob, {
          upsert: true,
          contentType: "image/jpeg"
        });

      if (uploadError) throw uploadError;

      /*
        Save the new portrait path in the profile.
      */

      const { error: updateError } = await client
        .from("citizen_profiles")
        .update({
          portrait_path: path,
          updated_at: new Date().toISOString()
        })
        .eq("user_id", user.id);

      if (updateError) throw updateError;

      closeEditor();

      saveButton.textContent = "Save portrait";

      showMessage(
        message,
        "Your StarVile portrait has been updated successfully!",
        "success"
      );

      /*
        Reload the profile and refresh the ID card.
      */

      await loadProfile();

    } catch (error) {
      showMessage(
        message,
        formatError(error) +
          " Check your Supabase Storage bucket and upload policies if the upload fails.",
        "error"
      );

    } finally {
      saveButton.disabled = false;
      saveButton.textContent = "Save portrait";
    }
  });
}

/* ------------------------------------------
   DOWNLOAD CARD AS PNG
------------------------------------------ */

function setupPngDownload() {
  const button = document.getElementById("downloadCardButton");
  if (!button) return;

  button.addEventListener("click", async () => {
    const card = document.getElementById("citizenCard");
    const message = document.getElementById("profileMessage");

    if (!card) {
      showMessage(message, "The citizenship card could not be found.", "error");
      return;
    }

    button.disabled = true;

    try {
      if (typeof window.html2canvas !== "function") {
        throw new Error("The PNG export library has not been loaded.");
      }

      const canvas = await window.html2canvas(card, {
        backgroundColor: "#f2dfe0",
        scale: 2,
        useCORS: true
      });

      const link = document.createElement("a");
      const id = document.getElementById("cardId")?.textContent || "citizen";
      link.download = "StarVile-" + id + ".png";
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch (error) {
      showMessage(message, formatError(error), "error");
    } finally {
      button.disabled = false;
    }
  });
}

/* ------------------------------------------
   LOGOUT
------------------------------------------ */

function setupLogout() {
  const button = document.getElementById("logoutButton");
  if (!button) return;

  button.addEventListener("click", async () => {
    try {
      const client = getClient();
      const { error } = await client.auth.signOut();
      if (error) throw error;

      window.location.href = "index.html";
    } catch (error) {
      const message = document.getElementById("profileMessage");
      showMessage(message, formatError(error), "error");
    }
  });
}

/* ------------------------------------------
   PUBLIC ACTIVE CITIZEN COUNT
------------------------------------------ */

async function updateActiveCitizenCount() {
  const elements = [
    document.getElementById("activeCitizenCount"),
    document.getElementById("registryCount")
  ].filter(Boolean);

  if (!elements.length) return;

  try {
    const client = getClient();
    const { data, error } = await client.rpc("get_active_citizen_count");

    if (error) throw error;

    for (const element of elements) {
      element.textContent = String(data ?? 0);
    }
  } catch (error) {
    console.error("Could not load active citizen count:", error);
    for (const element of elements) {
      element.textContent = "—";
    }
  }
}

async function setupPasswordReset() {
  const form = document.getElementById("resetPasswordForm");
  if (!form) return;

  const message = document.getElementById("resetMessage");
  const button = document.getElementById("resetButton");
  const client = getClient();

  button.disabled = true;
  message.textContent = "Checking your recovery link...";

  try {
    const { data, error } = await client.auth.getSession();
    if (error) throw error;

    if (!data.session) {
      message.textContent =
        "This recovery link is invalid or expired. Request a fresh password reset email.";
      return;
    }

    message.textContent = "Choose your new password.";
    button.disabled = false;

    form.addEventListener("submit", async (event) => {
      event.preventDefault();

      const password = document.getElementById("newPassword").value;
      const confirmPassword = document.getElementById("confirmPassword").value;

      if (password.length < 8) {
        message.textContent = "Password must be at least 8 characters.";
        return;
      }

      if (password !== confirmPassword) {
        message.textContent = "Passwords do not match.";
        return;
      }

      button.disabled = true;
      message.textContent = "Updating your password...";

      try {
        const { error: updateError } =
          await client.auth.updateUser({ password });

        if (updateError) throw updateError;

        message.textContent = "Password updated! Redirecting to login...";

        await client.auth.signOut();

        setTimeout(() => {
          window.location.href = "login.html";
        }, 1500);
      } catch (error) {
        console.error("Password reset failed:", error);
        message.textContent =
          error.message || "Could not update password. Request a fresh reset email.";
      } finally {
        button.disabled = false;
      }
    });
  } catch (error) {
    console.error("Recovery session check failed:", error);
    message.textContent =
      "Could not verify this recovery link. Request a fresh reset email.";
  }
}

/* ------------------------------------------
   CONFESSION WALL — V1
------------------------------------------ */


function setupConfessionWall() {
  const form = document.getElementById("confessionForm");
  if (!form) return;

  const bodyInput = document.getElementById("confessionBody");
  const anonymousInput = document.getElementById("confessionAnonymous");
  const count = document.getElementById("characterCount");
  const feed = document.getElementById("confessionFeed");
  const message = document.getElementById("confessionMessage");
  const submitButton = document.getElementById("confessionSubmit");
  
  const composerPanel = document.getElementById("composerPanel");
  const toggleComposer = document.getElementById("toggleComposer");
  const closeComposer = document.getElementById("closeComposer");

  function setComposerOpen(open) {
    if (!composerPanel || !toggleComposer) return;

    composerPanel.hidden = !open;
    toggleComposer.setAttribute("aria-expanded", String(open));

    if (open) {
      bodyInput.focus();
    } else {
      toggleComposer.focus();
    }
  }

  toggleComposer?.addEventListener("click", () => {
    setComposerOpen(composerPanel.hidden);
  });

  closeComposer?.addEventListener("click", () => {
    setComposerOpen(false);
  });

  const client = getClient();

  const constellationSymbols = ["✧", "✦", "⋆", "✳", "☾", "✴", "⋇"];

  function constellationFor(name, anonymous) {
    if (anonymous) return "✧";

    const score = [...String(name || "StarVile")].reduce(
      (total, char) => total + char.charCodeAt(0),
      0
    );

    return constellationSymbols[score % constellationSymbols.length];
  }

  function createButton(symbol, label, className = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `confession-icon-button ${className}`.trim();
    button.setAttribute("aria-label", label);
    button.title = label;

    const icon = document.createElement("span");
    icon.className = "action-symbol";
    icon.textContent = symbol;
    button.appendChild(icon);

    return button;
  }

  function createMenuItem(label, className = "") {
    const item = document.createElement("button");
    item.type = "button";
    item.textContent = label;
    if (className) item.className = className;
    return item;
  }

  bodyInput.addEventListener("input", () => {
    if (count) count.textContent = `${bodyInput.value.length} / 280`;
  });

  async function loadConfessions(openCommentsFor = null, openReplyFor = null) {
    feed.textContent = "Gathering the stars…";

    try {
      const { data: posts, error: postsError } =
        await client.rpc("get_confession_feed");

      if (postsError) throw postsError;

      const { data: authData, error: authError } =
        await client.auth.getUser();

      if (authError) throw authError;

      const user = authData.user;
      feed.replaceChildren();

      if (!posts || posts.length === 0) {
        const empty = document.createElement("p");
        empty.className = "confession-empty";
        empty.textContent =
          "The sky is quiet… be the first to cast a star.";
        feed.appendChild(empty);
        return;
      }

      const postIds = posts.map(post => post.id);

      const [likesResult, commentsResult] = await Promise.all([
        client
          .from("confession_likes")
          .select("confession_id, user_id")
          .in("confession_id", postIds),

        client
          .from("confession_comments")
          .select("id, confession_id, user_id, body, created_at")
          .in("confession_id", postIds)
          .order("created_at", { ascending: true })
      ]);

      if (likesResult.error) throw likesResult.error;
      if (commentsResult.error) throw commentsResult.error;

      const likes = likesResult.data || [];
      const comments = commentsResult.data || [];
      const commentIds = comments.map(comment => comment.id);
let replies = [];

if (commentIds.length > 0) {
    const { data, error } = await client
        .from("confession_comment_replies")
        .select("id, comment_id, user_id, body, created_at")
        .in("comment_id", commentIds)
        .order("created_at", { ascending: true });

    if (error) throw error;
    replies = data || [];
}

      for (const post of posts) {
        const article = document.createElement("article");
        article.className = "confession-post";
        article.dataset.postId = String(post.id);

        /* POST HEADER */
        const meta = document.createElement("div");
        meta.className = "confession-meta";

        const authorGroup = document.createElement("div");
        authorGroup.className = "confession-author";

        const authorName = post.author_name || "Anonymous";
        const anonymous = Boolean(post.is_anonymous);

        const constellation = document.createElement("span");
        constellation.className = "confession-constellation";
        constellation.setAttribute("aria-hidden", "true");
        constellation.textContent =
          constellationFor(authorName, anonymous);

        const author = document.createElement("span");
        author.textContent = authorName;

        authorGroup.append(constellation, author);

        const date = document.createElement("time");
        date.dateTime = post.created_at;
        date.textContent =
          new Date(post.created_at).toLocaleString();

        meta.append(authorGroup, date);

        /* OWNER THREE-DOT MENU */
        if (post.is_mine) {
          const menuWrap = document.createElement("div");
          menuWrap.className = "confession-menu-wrap";

          const menuTrigger = document.createElement("button");
          menuTrigger.type = "button";
          menuTrigger.className = "confession-menu-trigger";
          menuTrigger.textContent = "⋯";
          menuTrigger.setAttribute("aria-label", "Post options");
          menuTrigger.setAttribute("aria-expanded", "false");

          const menu = document.createElement("div");
          menu.className = "confession-menu";
          menu.hidden = true;

          menuTrigger.addEventListener("click", event => {
            event.stopPropagation();

            const opening = menu.hidden;
            menu.hidden = !opening;
            menuTrigger.setAttribute(
              "aria-expanded",
              String(opening)
            );
          });

          const visibility = createMenuItem(
            anonymous ? "Show username" : "Make anonymous"
          );

          visibility.addEventListener("click", async () => {
            visibility.disabled = true;

            try {
              const { error } = await client
                .from("confessions")
                .update({ is_anonymous: !anonymous })
                .eq("id", post.id);

              if (error) throw error;

              await loadConfessions(openCommentsFor);
            } catch (error) {
              showMessage(message, formatError(error), "error");
              visibility.disabled = false;
            }
          });

          const remove = createMenuItem(
            "Delete confession",
            "delete-action"
          );

          remove.addEventListener("click", async () => {
            if (!confirm("Delete this confession permanently?")) return;

            remove.disabled = true;

            try {
              const { error } = await client
                .from("confessions")
                .delete()
                .eq("id", post.id);

              if (error) throw error;

              await loadConfessions();
            } catch (error) {
              showMessage(message, formatError(error), "error");
              remove.disabled = false;
            }
          });

          menu.append(visibility, remove);
          menuWrap.append(menuTrigger, menu);
          meta.appendChild(menuWrap);
        }

        const text = document.createElement("p");
        text.className = "confession-body";
        text.textContent = post.body;

        article.append(meta, text);

        /* LIKE BUTTON */
        const socialActions = document.createElement("div");
        socialActions.className = "confession-social-actions";

        const postLikes = likes.filter(
          like => like.confession_id === post.id
        );

        const likedByMe = Boolean(
          user && postLikes.some(like => like.user_id === user.id)
        );

        const likeButton = createButton(
          likedByMe ? "♥" : "♡",
          likedByMe ? "Unlike" : "Like",
          likedByMe ? "is-liked" : ""
        );

        const likeCount = document.createElement("span");
        likeCount.textContent = String(postLikes.length);
        likeButton.appendChild(likeCount);
        likeButton.setAttribute("aria-pressed", String(likedByMe));

        
        likeButton.addEventListener("click", async () => {
    likeButton.disabled = true;

    try {
        const currentUser = await getCurrentUser();

        if (!currentUser) {
            throw new Error("Please log in to like a confession.");
        }

        const alreadyLiked = postLikes.some(
            like => like.user_id === currentUser.id
        );

        if (alreadyLiked) {
            const { error } = await client
                .from("confession_likes")
                .delete()
                .eq("confession_id", post.id)
                .eq("user_id", currentUser.id);

            if (error) throw error;

            const index = postLikes.findIndex(
                like => like.user_id === currentUser.id
            );

            if (index !== -1) postLikes.splice(index, 1);
        } else {
            const { error } = await client
                .from("confession_likes")
                .insert({
                    confession_id: post.id,
                    user_id: currentUser.id
                });

            if (error) throw error;

            postLikes.push({
                confession_id: post.id,
                user_id: currentUser.id
            });
        }

        const nowLiked = postLikes.some(
            like => like.user_id === currentUser.id
        );

        likeButton.querySelector(".action-symbol").textContent =
            nowLiked ? "♥" : "♡";

        likeCount.textContent = String(postLikes.length);

        likeButton.classList.toggle("is-liked", nowLiked);
        likeButton.setAttribute("aria-pressed", String(nowLiked));
        likeButton.setAttribute("aria-label", nowLiked ? "Unlike" : "Like");
        likeButton.title = nowLiked ? "Unlike" : "Like";

      } catch (error) {
        showMessage(message, formatError(error), "error");
      } finally {
        likeButton.disabled = false;
      }
    });


        /* COMMENTS TOGGLE */
        const postComments = comments.filter(
          comment => comment.confession_id === post.id
        );

        const commentButton = createButton("▤", "Show comments");
        const commentCount = document.createElement("span");
        commentCount.textContent = String(postComments.length);
        commentButton.appendChild(commentCount);

        socialActions.append(likeButton, commentButton);
        article.appendChild(socialActions);

        /* COMMENTS SECTION */
        const commentsArea = document.createElement("section");
        commentsArea.className = "confession-comments";
        commentsArea.hidden = String(openCommentsFor) !== String(post.id);

        commentButton.setAttribute(
          "aria-label",
          commentsArea.hidden ? "Show comments" : "Hide comments"
        );

        commentButton.addEventListener("click", () => {
          commentsArea.hidden = !commentsArea.hidden;
          commentButton.setAttribute(
            "aria-label",
            commentsArea.hidden ? "Show comments" : "Hide comments"
          );
        });

        const commentsTitle = document.createElement("p");
        commentsTitle.className = "confession-comments-title";
        commentsTitle.textContent = `Comments (${postComments.length})`;
        commentsArea.appendChild(commentsTitle);

        const commentsList = document.createElement("div");

        if (postComments.length === 0) {
          const emptyComments = document.createElement("p");
          emptyComments.className = "confession-empty";
          emptyComments.textContent =
            "No comments yet. Start the conversation.";
          commentsList.appendChild(emptyComments);
        }

        for (const comment of postComments) {
          const commentBox = document.createElement("div");
          commentBox.className = "confession-comment";

          const commentMeta = document.createElement("div");
          commentMeta.className = "confession-comment-meta";

          const commentAuthor = document.createElement("strong");
          commentAuthor.textContent =
            user && comment.user_id === user.id ? "You" : "✧ Member";

          const commentDate = document.createElement("time");
          commentDate.dateTime = comment.created_at;
          commentDate.textContent =
            new Date(comment.created_at).toLocaleString();

          commentMeta.append(commentAuthor, commentDate);

          const commentBody = document.createElement("p");
          commentBody.textContent = comment.body;
          commentBox.append(commentMeta, commentBody);

          if (user && comment.user_id === user.id) {
            const deleteComment = createButton("×", "Delete comment");

            deleteComment.addEventListener("click", async () => {
              if (!confirm("Delete your comment?")) return;

              deleteComment.disabled = true;

              try {
                const { error } = await client
                  .from("confession_comments")
                  .delete()
                  .eq("id", comment.id)
                  .eq("user_id", user.id);

                if (error) throw error;

                await loadConfessions(openCommentsFor);
              } catch (error) {
                showMessage(message, formatError(error), "error");
                deleteComment.disabled = false;
              }
            });

            commentMeta.appendChild(deleteComment);
          }

          
const commentReplies = replies.filter(
    reply => reply.comment_id === comment.id
);

const replyButton = document.createElement("button");
replyButton.type = "button";
replyButton.className = "confession-reply-toggle";
replyButton.textContent = `↳ Reply · ${commentReplies.length}`;

const replyArea = document.createElement("div");
replyArea.className = "confession-replies";

for (const reply of commentReplies) {
    const item = document.createElement("div");
    item.className = "confession-reply";

    const author = document.createElement("strong");
    author.textContent =
        user && reply.user_id === user.id ? "You" : "✧ Member";

    const body = document.createElement("p");
    body.textContent = reply.body;

    item.append(author, body);

    if (user && reply.user_id === user.id) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "×";
        remove.className = "confession-reply-delete";
        remove.setAttribute("aria-label", "Delete reply");

        remove.addEventListener("click", async () => {
            if (!confirm("Delete your reply?")) return;

            remove.disabled = true;

            try {
                const { error } = await client
                    .from("confession_comment_replies")
                    .delete()
                    .eq("id", reply.id)
                    .eq("user_id", user.id);

                if (error) throw error;

                remove.closest(".confession-reply").remove();

const index = commentReplies.findIndex(
    item => item.id === reply.id
);

if (index !== -1) commentReplies.splice(index, 1);

replyButton.textContent = `↳ Reply · ${commentReplies.length}`;
            } catch (error) {
                showMessage(message, formatError(error), "error");
                remove.disabled = false;
            }
        });

        item.appendChild(remove);
    }

    replyArea.appendChild(item);
}

const replyForm = document.createElement("form");
replyForm.className = "confession-reply-form";
replyForm.hidden = String(openReplyFor) !== String(comment.id);

const replyInput = document.createElement("textarea");
replyInput.placeholder = "Write a reply…";
replyInput.maxLength = 1000;
replyInput.required = true;
replyInput.rows = 1;

const send = document.createElement("button");
send.type = "submit";
send.textContent = "Reply";

replyForm.append(replyInput, send);

replyButton.addEventListener("click", () => {
    replyForm.hidden = !replyForm.hidden;

    if (!replyForm.hidden) replyInput.focus();
});

replyForm.addEventListener("submit", async event => {
    event.preventDefault();

    const body = replyInput.value.trim();
    if (!body) return;

    send.disabled = true;

    try {
        const currentUser = await getCurrentUser();

        if (!currentUser) {
            throw new Error("Please log in to reply.");
        }

        const { data: profile, error: profileError } = await client
            .from("citizen_profiles")
            .select("status")
            .eq("user_id", currentUser.id)
            .maybeSingle();

        if (profileError) throw profileError;

        if (!profile || profile.status !== "active") {
            throw new Error("Only active members can reply.");
        }

        const { data: newReply, error } = await client
    .from("confession_comment_replies")
    .insert({
        comment_id: comment.id,
        user_id: currentUser.id,
        body
    })
    .select("id, comment_id, user_id, body, created_at")
    .single();

if (error) throw error;

// Add the new reply without rebuilding the confession wall.
commentReplies.push(newReply);

const item = document.createElement("div");
item.className = "confession-reply";

const author = document.createElement("strong");
author.textContent = "You";

const replyBody = document.createElement("p");
replyBody.textContent = newReply.body;

const remove = document.createElement("button");
remove.type = "button";
remove.textContent = "×";
remove.className = "confession-reply-delete";
remove.setAttribute("aria-label", "Delete reply");

remove.addEventListener("click", async () => {
    if (!confirm("Delete your reply?")) return;

    remove.disabled = true;

    try {
        const { error } = await client
            .from("confession_comment_replies")
            .delete()
            .eq("id", newReply.id)
            .eq("user_id", currentUser.id);

        if (error) throw error;

        item.remove();

        const index = commentReplies.findIndex(
            reply => reply.id === newReply.id
        );

        if (index !== -1) commentReplies.splice(index, 1);

        replyButton.textContent =
            `↳ Reply · ${commentReplies.length}`;
    } catch (error) {
        showMessage(message, formatError(error), "error");
        remove.disabled = false;
    }
});

item.append(author, replyBody, remove);
replyArea.insertBefore(item, replyForm);

replyButton.textContent = `↳ Reply · ${commentReplies.length}`;
replyInput.value = "";
    } catch (error) {
        showMessage(message, formatError(error), "error");
        send.disabled = false;
    }
});

replyArea.appendChild(replyForm);
commentBox.append(replyButton, replyArea);
commentsList.appendChild(commentBox);

        }

        commentsArea.appendChild(commentsList);

        /* COMMENT FORM */
        const commentForm = document.createElement("form");
        commentForm.className = "confession-comment-form";

        const commentInput = document.createElement("textarea");
        commentInput.maxLength = 1000;
        commentInput.rows = 1;
        commentInput.placeholder = "Write a comment…";
        commentInput.setAttribute("aria-label", "Write a comment");
        commentInput.required = true;

        const commentSubmit = document.createElement("button");
        commentSubmit.type = "submit";
        commentSubmit.textContent = "Post";

        commentForm.append(commentInput, commentSubmit);

        commentForm.addEventListener("submit", async event => {
          event.preventDefault();

          const body = commentInput.value.trim();

          if (!body || body.length > 1000) {
            showMessage(
              message,
              "Comments must be between 1 and 1000 characters.",
              "error"
            );
            return;
          }

          commentSubmit.disabled = true;

          try {
            const currentUser = await getCurrentUser();

            if (!currentUser) {
              throw new Error("Please log in to comment.");
            }

            const { data: profile, error: profileError } =
              await client
                .from("citizen_profiles")
                .select("status")
                .eq("user_id", currentUser.id)
                .maybeSingle();

            if (profileError) throw profileError;

            if (!profile || profile.status !== "active") {
              throw new Error(
                "Only active StarVile members can comment."
              );
            }

            const { error } = await client
              .from("confession_comments")
              .insert({
                confession_id: post.id,
                user_id: currentUser.id,
                body
              });

            if (error) throw error;

            showMessage(message, "Comment posted!", "success");
            await loadConfessions(post.id);
          } catch (error) {
            showMessage(message, formatError(error), "error");
            commentSubmit.disabled = false;
          }
        });

        commentsArea.appendChild(commentForm);
        article.appendChild(commentsArea);
        feed.appendChild(article);
      }
    } catch (error) {
      console.error("Confession wall error:", error);
      feed.textContent = "Could not load confessions. Please try again.";
      showMessage(message, formatError(error), "error");
    }
  }

  /* CREATE CONFESSION */
  form.addEventListener("submit", async event => {
    event.preventDefault();

    const body = bodyInput.value.trim();

    if (!body || body.length > 280) {
      showMessage(
        message,
        "Write between 1 and 280 characters.",
        "error"
      );
      return;
    }

    submitButton.disabled = true;

    try {
      const user = await getCurrentUser();

      if (!user) {
        throw new Error("Please log in to publish a confession.");
      }

      const { data: profile, error: profileError } = await client
        .from("citizen_profiles")
        .select("status")
        .eq("user_id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (!profile || profile.status !== "active") {
        throw new Error(
          "Only active StarVile members can publish confessions."
        );
      }

      const { error } = await client
        .from("confessions")
        .insert({
          author_id: user.id,
          body,
          is_anonymous: anonymousInput.checked
        });

      if (error) throw error;

      bodyInput.value = "";
      anonymousInput.checked = false;

      if (count) count.textContent = "0 / 280";

      showMessage(message, "Your star has been cast.", "success");
      await loadConfessions();
    } catch (error) {
      showMessage(message, formatError(error), "error");
    } finally {
      submitButton.disabled = false;
    }
  });

  loadConfessions();
}

/* ------------------------------------------
   STARTUP
------------------------------------------ */

document.addEventListener("DOMContentLoaded", () => {
  setupRegistration();
  setupLogin();
  setupProfileEditing();
  setupPortraitUpload();
  setupPngDownload();
  setupLogout();
  updateActiveCitizenCount();
  loadProfile();
  setupConfessionWall();
  setupPasswordReset();
  setupForgotPassword();
  
});