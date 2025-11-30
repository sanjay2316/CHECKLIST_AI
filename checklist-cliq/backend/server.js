require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { v4: uuidv4 } = require("uuid");
const fetch = require("node-fetch");
const rateLimit = require("express-rate-limit");

const { Checklist, mongoose } = require("./models");
const { generateChecklist } = require("./llm.generate");

const app = express();
app.use(cors());
app.use(helmet());
app.use(express.json());

// Connect to Mongo or fallback to in-memory
(async () => {
  if (!process.env.MONGO_URI) {
    console.log("Using in-memory DB");
    return;
  }
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("Mongo connected");
  } catch (err) {
    console.log("Mongo failed", err);
  }
})();

// In-memory fallback (only used if Mongo not connected)
const Memory = { checklists: {} };

// Save Checklist (Mongo or Memory)
async function saveChecklist(cl) {
  if (mongoose.connection.readyState === 1) {
    return (await Checklist.create(cl)).toObject();
  }
  Memory.checklists[cl._id] = cl;
  return cl;
}

// Get all checklists
async function getChecklists() {
  if (mongoose.connection.readyState === 1) {
    return Checklist.find({}).sort({ created_at: -1 }).lean();
  }
  return Object.values(Memory.checklists);
}

// Update a checklist item
async function updateItem(checklistId, itemId, done) {
  if (mongoose.connection.readyState === 1) {
    const cl = await Checklist.findById(checklistId);
    if (!cl) return null;
    const item = cl.items.find(i => i.id === itemId);
    if (!item) return null;
    item.done = done;
    await cl.save();
    return cl;
  }

  const cl = Memory.checklists[checklistId];
  if (!cl) return null;
  const item = cl.items.find(i => i.id === itemId);
  if (!item) return null;
  item.done = done;
  return cl;
}

// Rate limiter for LLM endpoint
const limiter = rateLimit({
  windowMs: (process.env.RATE_LIMIT_WINDOW_MINUTES || 1) * 60 * 1000,
  max: process.env.RATE_LIMIT_MAX_REQUESTS || 20
});

// ========================= ROUTES ===============================

// GENERATE with LLM
app.post("/generateChecklist", limiter, async (req, res) => {
  try {
    const out = await generateChecklist(req.body);
    res.json({ success: true, ...out });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CREATE checklist
app.post("/createChecklist", async (req, res) => {
  const { title, message, items } = req.body;

  const cl = {
    _id: uuidv4(),  // <-- FIXED: use UUID as MongoDB string ID
    title,
    message,
    items: items.map(t => ({
      id: uuidv4(),
      text: t,
      done: false
    })),
    created_at: new Date()
  };

  const saved = await saveChecklist(cl);
  res.json({ success: true, checklist: saved });
});

// LIST checklists
app.get("/list", async (_req, res) => {
  res.json({ success: true, checklists: await getChecklists() });
});

// TOGGLE item
app.post("/updateItem", async (req, res) => {
  const { checklistId, itemId, done } = req.body;
  const updated = await updateItem(checklistId, itemId, done);
  if (!updated) return res.status(404).json({ error: "Not found" });
  res.json({ success: true, checklist: updated });
});

// HEALTH
app.get("/health", (req, res) => {
  res.json({ ok: true, ts: Date.now() });
});

// START SERVER
app.listen(process.env.PORT, () => {
  console.log("Server running on", process.env.PORT);
});
