import { config } from "./config.js";
import type { Listening } from "./types.js";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const photo = $<HTMLImageElement>("profile-photo");
const socials = $("socials");
const status = $("music-status");
const empty = $("music-empty");
const card = $<HTMLAnchorElement>("track");
const cover = $<HTMLImageElement>("cover");
const progress = $<HTMLProgressElement>("progress");
let current: Listening = { state: "unavailable" };
let pending = false;
const icons = new Set(["instagram", "music", "linkedin", "mail"]);

function safeUrl(value: string, protocols: string[]) {
  try {
    const parsed = new URL(value, location.origin);
    return protocols.includes(parsed.protocol) ? parsed.href : null;
  } catch { return null; }
}

function icon(name: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(svg.namespaceURI, "use");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}

const photoNumber = 1 + Math.floor(Math.random() * config.profilePictureCount);
const photoUrl = safeUrl(config.profilePicture || `/assets/pfp${photoNumber}.jpeg`, ["http:", "https:"]);
if (photoUrl) {
  photo.addEventListener("load", () => { photo.hidden = false; });
  photo.addEventListener("error", () => { photo.hidden = true; });
  photo.src = photoUrl;
}
const quote = config.quotes[Math.floor(Math.random() * config.quotes.length)];
$("quote").textContent = `“${quote}”`;
for (const social of config.social) {
  if (!social.url || !icons.has(social.icon)) continue;
  const url = safeUrl(social.url, ["https:", "mailto:"]);
  if (!url) continue;
  const link = document.createElement("a");
  link.className = "social-link";
  link.href = url;
  link.setAttribute("aria-label", social.label);
  link.title = social.label;
  if (!url.startsWith("mailto:")) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  link.append(icon(social.icon));
  socials.append(link);
}
socials.hidden = !socials.children.length;

function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
function ago(ms: number | null) {
  if (!ms) return "Most recent track";
  const minutes = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (minutes < 1) return "Played just now";
  if (minutes < 60) return "Played " + minutes + "m ago";
  if (minutes < 1440) return "Played " + Math.floor(minutes / 60) + "h ago";
  return "Played " + Math.floor(minutes / 1440) + "d ago";
}
function tick() {
  if (current.state === "playing") {
    const { track, fetchedAt, progressMs } = current;
    const time = Math.min(track.durationMs, progressMs + Math.max(0, Date.now() - fetchedAt));
    progress.max = Math.max(1, track.durationMs);
    progress.value = time;
    $("elapsed").textContent = clock(time);
  } else if (current.state === "last_played") {
    $("last-played").textContent = ago(current.playedAt);
  }
}
function render(data: Listening) {
  current = data;
  const live = data.state === "playing";
  const available = data.state !== "unavailable";
  status.classList.toggle("live", live);
  status.replaceChildren();
  if (live) {
    const equalizer = document.createElement("span");
    equalizer.className = "eq";
    equalizer.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 4; i++) equalizer.append(document.createElement("i"));
    status.append(equalizer, "CURRENTLY LISTENING");
  } else {
    const label = data.state === "last_known" ? "LAST KNOWN TRACK" : available ? "LAST PLAYED" : "MUSIC";
    status.append(icon(available ? "history" : "music"), label);
  }
  card.hidden = !available;
  empty.hidden = available;
  if (data.state === "unavailable") {
    card.removeAttribute("href");
    return;
  }
  const { track } = data;
  const url = safeUrl(track.url, ["https:"]);
  if (!url || new URL(url).hostname !== "open.spotify.com") {
    render({ state: "unavailable" });
    return;
  }
  card.href = url;
  $("track-name").textContent = track.title;
  $("track-artist").textContent = [track.artist, track.album].filter(Boolean).join(" · ");
  const image = track.image && safeUrl(track.image, ["https:"]);
  if (image !== cover.getAttribute("src")) {
    cover.hidden = true;
    if (image) cover.src = image;
    else cover.removeAttribute("src");
  }
  $("playing-progress").hidden = !live;
  $("last-played").hidden = data.state !== "last_played";
  $("duration").textContent = clock(track.durationMs);
  tick();
}
cover.addEventListener("load", () => { cover.hidden = false; });
cover.addEventListener("error", () => { cover.hidden = true; });
async function refresh() {
  if (pending || document.hidden) return;
  pending = true;
  try {
    const response = await fetch("/api/spotify", { signal: AbortSignal.timeout(25_000) });
    if (!response.ok) throw new Error("Spotify unavailable");
    const data = await response.json() as Listening;
    if (data.state === "unavailable" && current.state !== "unavailable") {
      render({ state: "last_known", track: current.track });
    } else {
      render(data);
    }
  } catch {
    if (current.state !== "unavailable") render({ state: "last_known", track: current.track });
  } finally { pending = false; }
}
void refresh();
setInterval(refresh, config.pollIntervalMs);
setInterval(tick, 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) void refresh(); });

// Anonymous correspondence: no name or email is requested.
const messageForm = document.querySelector<HTMLFormElement>("#message-form");
if (messageForm) {
  const message = $<HTMLTextAreaElement>("visitor-message");
  const send = $<HTMLButtonElement>("message-send");
  const feedback = $("message-feedback");
  let sending = false;
  messageForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending) return;
    const text = message.value.trim();
    if (!text || text.length > 1000) {
      feedback.textContent = "write a message (1–1000 characters).";
      message.focus();
      return;
    }
    if ($<HTMLInputElement>("message-botcheck").checked) return;
    sending = true;
    send.disabled = true;
    message.readOnly = true;
    feedback.textContent = "sending...";
    try {
      const data = new FormData(messageForm);
      data.set("message", text);
      const response = await fetch(messageForm.action, {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(data)),
        credentials: "omit",
        signal: AbortSignal.timeout(15_000),
      });
      const result = await response.json().catch(() => null) as {
        success?: boolean;
        message?: string;
        body?: { message?: string };
        error?: string;
      } | null;
      if (!response.ok || result?.success !== true) {
        // Web3Forms also uses 429 for temporary anti-spam rate limits, so
        // only show the quota joke when the provider explicitly says so.
        const reason = [result?.message, result?.body?.message, result?.error]
          .filter((value): value is string => typeof value === "string").join(" ");
        if (/\bquota\b|\bmonthly\b.{0,50}\b(?:limit|submissions?|messages?|emails?)\b|\b(?:submission|plan|account) limit\b/i.test(reason)
          && /\b(?:exceeded|exhausted|reached|depleted|used up|used all|over the limit|no remaining|no more|upgrade)\b/i.test(reason)) {
          feedback.textContent = "this developer is too broke to receive more messages this month. please donate to keep him emotionally available.";
          return;
        }
        if (response.status === 429) {
          feedback.textContent = "too many messages too quickly. please try again later.";
          return;
        }
        throw new Error("Message not sent");
      }
      messageForm.reset();
      feedback.textContent = "your words found their way to me.";
    } catch {
      feedback.textContent = "couldn't confirm delivery. please try again.";
    } finally {
      sending = false;
      send.disabled = false;
      message.readOnly = false;
    }
  });
}
