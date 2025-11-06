// backend/server.js
import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import bodyParser from "body-parser";
import nodemailer from "nodemailer";
import fs from "fs";
import path from "path";
import OpenAI from "openai";

import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config();
const app = express();
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

app.use(cors({
  origin: ['https://vitalaid.online', 'https://www.vitalaid.online']
}));
app.use(bodyParser.json());
app.use(express.static("website"));

// ------------------ User Data Helpers ------------------
const USERS_FILE = path.join(__dirname, "users.json");

  function loadUsers() {
  try {
    const data = fs.readFileSync(USERS_FILE, "utf8");
    const raw = JSON.parse(data);
    return Array.isArray(raw) ? raw : Object.values(raw);
  } catch {
    return [];
  }
}

function saveUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

// ------------------ Email Setup ------------------
const verificationCodes = {}; // { email: { code, type } }

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// ------------------ Routes ------------------

// 📤 Send verification code
app.post("/send-code", async (req, res) => {
  const { email, type } = req.body;
  if (!email || !type) {
    return res.status(400).json({ result: "Email and type required" });
  }

  const code = Math.floor(100000 + Math.random() * 900000).toString();
  verificationCodes[email] = { code, type };

  const mailOptions = {
    from: `Vital Aid <${process.env.EMAIL_USER}>`,
    to: email,
    subject: "Vital Aid Verification Code",
    html: `<p>Hello,</p>
           <p>Your verification code is: <strong>${code}</strong></p>
           <p>Use this code to ${type === "recover" ? "recover your account" : "complete registration"}.</p>`
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`📧 Sent code ${code} to ${email}`);
    res.json({ result: "Verification code sent successfully" });
  } catch (error) {
    console.error("❌ Email error:", error);
    res.status(500).json({ result: "Failed to send email" });
  }
});

 // ✅ Verify code and return accounts
app.post("/verify-code", (req, res) => {
  const { email, code, type } = req.body;
  const record = verificationCodes[email];

  if (!record || record.code !== code || record.type !== type) {
    return res.status(400).json({ message: "Incorrect or expired verification code." });
  }

  delete verificationCodes[email];

  const users = loadUsers();
  const accounts = users.filter(u => u.email.toLowerCase() === email.toLowerCase());

  res.json({
    message: "Code verified",
    verified: true,
    accounts: accounts.map(u => ({ username: u.username }))
  });
});


// 🔍 Get accounts by email
app.post("/get-accounts", (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ result: "Email required" });

  const users = loadUsers();
  const accounts = users.filter(u => u.email.toLowerCase() === email.toLowerCase());

  res.json({ result: accounts });
});

// 📝 Register user
app.post("/register", (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password) {
    return res.status(400).json({ result: "All fields are required" });
  }

  const users = loadUsers();

  if (users.some(u => u.email.toLowerCase() === email.toLowerCase())) {
    return res.status(400).json({ result: "Email already in use." });
  }

  users.push({ username, email, password });
  saveUsers(users);

  console.log(`✅ Registered new user: ${username} (${email})`);
  res.json({ result: "Registration successful!" });
});

// 🔑 Update password
app.post("/update-password", (req, res) => {
  const { email, username, newPass } = req.body;
  if (!email || !username || !newPass) {
    return res.status(400).json({ result: "Email, username, and new password required" });
  }

  const users = loadUsers();
  const userIndex = users.findIndex(u => u.email === email && u.username === username);
  if (userIndex === -1) return res.status(404).json({ result: "User not found" });

  users[userIndex].password = newPass;
  saveUsers(users);

  console.log(`🔐 Password updated for ${username} (${email})`);
  res.json({ result: "Password updated successfully!" });
});

// ------------------ AI-Only Search ------------------
app.post("/search", async (req, res) => {
  const { query } = req.body;
  if (!query) return res.status(400).json({ result: "Query is required" });

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: "You are a helpful assistant that answers any question clearly and accurately." },
        { role: "user", content: query }
      ],
      max_tokens: 500
    });

    const answer = response.choices[0].message.content;
    res.json({ result: answer || "No answer available." });

  } catch (err) {
    console.error("❌ Search error:", err);
    res.status(500).json({ result: "Search failed. Please try again." });
  }
});

// ------------------ Catch-all ------------------
app.use((req, res) => {
  res.status(404).json({ result: "Route not found" });
});

// ------------------ Start Server ------------------
// ------------------ Start Server ------------------
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Vital Aid backend running at http://localhost:${PORT}`);
});
