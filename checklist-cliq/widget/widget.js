const API = "http://localhost:3000";

function el(id) { return document.getElementById(id); }

// Generate AI tasks
async function generate() {
  const plan = el("plan").value;
  const user_prompt = el("user_prompt").value;

  if (!plan.trim()) return alert("Please enter a plan!");

  const res = await fetch(API + "/generateChecklist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plan, user_prompt, max_items: 6 })
  });

  const j = await res.json();

  el("suggested").innerHTML = "";

  j.items.forEach(i => {
    const div = document.createElement("div");
    div.className = "suggested-item";
    div.innerHTML = `
      <input type="checkbox" checked>
      <span>${i}</span>
    `;
    el("suggested").appendChild(div);
  });
}

// Create checklist
async function createChecklist() {
  const title = el("title").value || "Checklist";
  const message = el("plan").value;

  const items = [...document.querySelectorAll(".suggested-item input")]
    .filter(cb => cb.checked)
    .map(cb => cb.parentElement.querySelector("span").textContent.trim());

  if (items.length === 0) return alert("No items selected!");

  const res = await fetch(API + "/createChecklist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, message, items })
  });

  alert("Checklist created!");
  el("suggested").innerHTML = "";
  loadList();
}

// Load checklist list
async function loadList() {
  const res = await fetch(API + "/list");
  const j = await res.json();

  const box = el("list");
  box.innerHTML = "";

  j.checklists.forEach(c => {
    const card = document.createElement("div");
    card.className = "checklist-card";

    card.innerHTML = `
      <b>${c.title}</b><br>
      <small>${c.message}</small><br><br>
      ${c.items.map(i => `
        <div>
          <input type='checkbox' ${i.done ? "checked" : ""} 
            onchange="toggleItem('${c._id}', '${i.id}', this.checked)">
          ${i.text}
        </div>
      `).join("")}
    `;

    box.appendChild(card);
  });
}

// Toggle item
async function toggleItem(clId, itemId, done) {
  await fetch(API + "/updateItem", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ checklistId: clId, itemId, done })
  });

  loadList();
}

loadList();
