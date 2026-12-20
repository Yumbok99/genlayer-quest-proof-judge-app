// Quest Proof Judge — frontend for the GenLayer Studionet contract.
// Reads use the official genlayer-js SDK with no wallet; writes connect an
// injected browser wallet and switch it to Studionet (chain 61999, free
// test GEN). This app never touches mainnet.
import { createClient } from "https://esm.sh/genlayer-js@2.2.1";
import { studionet } from "https://esm.sh/genlayer-js@2.2.1/chains";

const CONTRACT = "0x3be19267De7ec4DDD426AC0B43499019f4800588";
const EXPLORER = `https://explorer-studio.genlayer.com/address/${CONTRACT}`;

const readClient = createClient({ chain: studionet });
let account = null;
let writeClient = null;
let quests = [];

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
const short = (a) => (a && a.length > 14 ? `${a.slice(0, 8)}…${a.slice(-6)}` : a || "—");

// The Studionet RPC occasionally drops a request; reads are idempotent, retry.
async function read(fn, args = []) {
  let lastErr;
  for (let i = 0; i < 4; i++) {
    try {
      return await readClient.readContract({
        address: CONTRACT,
        functionName: fn,
        args,
      });
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr;
}

function badge(status) {
  const label = {
    pending: "Pending",
    completed: "Completed",
    not_completed: "Not completed",
    inconclusive: "Inconclusive",
  }[status] || status;
  return `<span class="badge badge-${esc(status)}">${esc(label)}</span>`;
}

async function loadQuests() {
  $("docketStatus").textContent = "Reading the contract…";
  try {
    const count = Number(await read("quest_count"));
    $("statCount").textContent = String(count);
    if (count === 0) {
      quests = [];
      $("docketStatus").textContent = "";
      $("questList").innerHTML =
        `<div class="empty">No quests filed yet — the docket is empty.<br>` +
        `Be the first: file one below, then call the judge.</div>`;
      return;
    }
    // list_quests(offset, limit) caps limit at 50; page through all.
    const all = [];
    for (let offset = 0; offset < count; offset += 50) {
      const raw = await read("list_quests", [offset, 50]);
      all.push(...JSON.parse(raw));
    }
    quests = all.reverse(); // newest first for display
    $("docketStatus").textContent =
      `${count} quest${count === 1 ? "" : "s"} read live from Studionet. Click one for the full record.`;
    $("questList").innerHTML = quests.map((q) => `
      <button class="quest" type="button" data-id="${q.id}">
        <div class="quest-top">
          <span class="quest-title">#${q.id} · ${esc(q.title)}</span>
          ${badge(q.status)}
        </div>
        <div class="quest-meta">${esc(q.criteria)}</div>
        <div class="quest-meta">Evidence: ${esc(q.evidence_url)} · filed by ${esc(short(q.submitter))}${
          q.status !== "pending" ? ` · confidence ${q.confidence}%` : ""
        }</div>
      </button>`).join("");
    document.querySelectorAll(".quest").forEach((el) =>
      el.addEventListener("click", () => showDetail(Number(el.dataset.id))));
  } catch (e) {
    $("docketStatus").textContent =
      `Could not read the contract right now (${e.shortMessage || e.message}). ` +
      `The contract is on the explorer — try Refresh in a moment.`;
  }
}

async function showDetail(id) {
  const panel = $("detail");
  panel.classList.remove("hidden");
  $("detailTitle").textContent = `Quest #${id}`;
  $("detailBody").innerHTML = `<p class="muted">Loading record…</p>`;
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    const q = JSON.parse(await read("get_quest", [id]));
    const mine = account && q.submitter.toLowerCase() === account.toLowerCase();
    $("detailTitle").innerHTML = `#${q.id} · ${esc(q.title)} ${badge(q.status)}`;
    $("detailBody").innerHTML = `
      <dl class="detail-grid">
        <div><dt>Criteria</dt><dd>${esc(q.criteria)}</dd></div>
        <div><dt>Evidence</dt><dd><a href="${esc(q.evidence_url)}" target="_blank" rel="noopener">${esc(q.evidence_url)}</a></dd></div>
        <div><dt>Filed by</dt><dd><code>${esc(q.submitter)}</code></dd></div>
        <div><dt>Filed at</dt><dd>${esc(q.submitted_at || "—")}</dd></div>
      </dl>
      ${q.status === "pending"
        ? `<div class="verdict-box">Awaiting judgment. Only the filing wallet
             (<code>${esc(short(q.submitter))}</code>) or the contract owner can call the judge.</div>`
        : `<div class="verdict-box"><strong>Verdict: ${esc(q.status)}</strong>
             · confidence ${q.confidence}% · judged ${q.judge_count}×
             ${q.judged_at ? `· ${esc(q.judged_at)}` : ""}<br>${esc(q.reasoning)}</div>`}
      <p style="margin-top:1rem">
        <button id="judgeBtn" class="btn btn-gold" type="button">
          ${q.status === "pending" ? "Call the judge" : "Re-judge"}
        </button>
        <span id="judgeStatus" class="muted" aria-live="polite">
          ${account ? (mine ? "You filed this quest — you can judge it." : "Connected wallet did not file this quest; judging will revert unless it is the owner.") : "Connect the filing wallet to judge."}
        </span>
      </p>`;
    $("judgeBtn").addEventListener("click", () => judge(id));
  } catch (e) {
    $("detailBody").innerHTML =
      `<p class="muted">Could not load quest #${id}: ${esc(e.shortMessage || e.message)}</p>`;
  }
}

async function connectWallet() {
  if (!window.ethereum) {
    throw new Error("No browser wallet found. Install MetaMask (or open this page in your wallet browser).");
  }
  const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
  account = accounts[0];
  writeClient = createClient({ chain: studionet, account });
  // Switch (and add if needed) the wallet to GenLayer Studionet.
  await writeClient.connect("studionet");
  $("connectBtn").textContent = short(account);
  return account;
}

async function ensureWallet(statusEl) {
  if (account && writeClient) return;
  statusEl.textContent = "Connecting wallet and switching to Studionet (free test GEN)…";
  await connectWallet();
}

async function waitTx(hash, statusEl) {
  statusEl.innerHTML =
    `Transaction sent: <code>${esc(short(hash))}</code> — validators are deliberating…`;
  const receipt = await readClient.waitForTransactionReceipt({
    hash,
    status: "FINALIZED",
    interval: 3000,
    retries: 100,
  });
  return receipt;
}

async function judge(id) {
  const btn = $("judgeBtn");
  const status = $("judgeStatus");
  btn.disabled = true;
  try {
    await ensureWallet(status);
    status.textContent = "Confirm the judge transaction in your wallet (Studionet, test GEN)…";
    const hash = await writeClient.writeContract({
      address: CONTRACT,
      functionName: "judge",
      args: [id],
      value: 0n,
    });
    await waitTx(hash, status);
    status.textContent = "Verdict finalized. Reloading the record…";
    await loadQuests();
    await showDetail(id);
  } catch (e) {
    status.textContent = `Judge failed: ${e.shortMessage || e.message}`;
    btn.disabled = false;
  }
}

$("connectBtn").addEventListener("click", async () => {
  try {
    await connectWallet();
  } catch (e) {
    $("connectBtn").textContent = "Connect wallet";
    alert(e.shortMessage || e.message);
  }
});

$("refreshBtn").addEventListener("click", loadQuests);
$("detailClose").addEventListener("click", () => $("detail").classList.add("hidden"));

$("submitForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("submitBtn");
  const status = $("submitStatus");
  btn.disabled = true;
  try {
    await ensureWallet(status);
    status.textContent = "Confirm the submit transaction in your wallet (Studionet, test GEN)…";
    const hash = await writeClient.writeContract({
      address: CONTRACT,
      functionName: "submit_quest",
      args: [$("fTitle").value.trim(), $("fCriteria").value.trim(), $("fEvidence").value.trim()],
      value: 0n,
    });
    await waitTx(hash, status);
    status.innerHTML =
      `Quest filed and finalized. It is now on the docket — open it and call the judge ` +
      `from this same wallet. Contract: <a href="${EXPLORER}" target="_blank" rel="noopener">explorer</a>.`;
    e.target.reset();
    await loadQuests();
    document.getElementById("quests").scrollIntoView({ behavior: "smooth" });
  } catch (err) {
    status.textContent = `Submit failed: ${err.shortMessage || err.message}`;
  } finally {
    btn.disabled = false;
  }
});

loadQuests();
