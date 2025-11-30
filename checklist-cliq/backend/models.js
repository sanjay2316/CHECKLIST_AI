const mongoose = require("mongoose");

const ItemSchema = new mongoose.Schema({
  id: { type: String, required: true },
  text: String,
  done: Boolean
}, { _id: false });

const ChecklistSchema = new mongoose.Schema({
  _id: { type: String, required: true },  // Use UUID as string ID
  title: String,
  message: String,
  items: [ItemSchema],
  created_at: { type: Date, default: Date.now }
});

const Checklist = mongoose.model("Checklist", ChecklistSchema);
module.exports = { Checklist, mongoose };
