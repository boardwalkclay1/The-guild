"use strict";

const loginForm = document.getElementById("loginForm");
const loginButton = document.getElementById("loginButton");
const loginError = document.getElementById("loginError");

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await login();
});

async function login() {
  const username = document.getElementById("loginUser").value.trim();
  const password = document.getElementById("loginPass").value;

  loginError.textContent = "";

  if (!username || !password) {
    loginError.textContent = "Enter username and password.";
    return;
  }

  loginButton.disabled = true;
  loginButton.textContent = "Verifying Membership...";

  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      credentials: "same-origin",
      body: JSON.stringify({
        username,
        password
      })
    });

    const data = await response.json();

    if (!response.ok || data.success !== true) {
      loginError.textContent =
        data.error || "Invalid username or password.";
      return;
    }

    // The backend issues a secure HttpOnly session cookie.
    // Do not use localStorage to grant paid membership.
    window.location.href = data.role === "master"
      ? "/guild/portal/master"
      : "/guild/portal/student";

  } catch (error) {
    console.error("Guild login error:", error);
    loginError.textContent =
      "Unable to connect to the Guild. Please try again.";

  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "Enter the Guild";
  }
}
