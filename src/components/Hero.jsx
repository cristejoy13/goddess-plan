import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePlanDays } from '../utils/userPlan';
import { mergeNotebookBlobs } from '../utils/mergeNotebook';
import { useWorkouts, markWorkout, unmarkWorkout } from '../utils/useWorkouts';
import { loadWorkouts, saveWorkouts, logWorkout, dayKey as workoutDayKey } from '../utils/workoutLog';
import { ask } from '../utils/ask';
import { useDictation, joinSpeech } from '../utils/dictation';
import { RichNote, NoteToolbar } from './RichNote';
import { noteText, appendSpeech, showRichCursorAtEnd } from '../utils/richNote';
import { cycleToday } from '../utils/cycle';
import { dayTypeOf, chosenPlan, DAY_NAMES as WEEKDAY_NAMES } from '../data/mealDays';


const jsDay    = new Date().getDay();
const dayIndex = jsDay === 0 ? 6 : jsDay - 1;

const DAY_IDS = ['day-monday', 'day-tuesday', 'day-wednesday', 'day-thursday', 'day-friday', 'day-saturday', 'day-sunday'];
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// This week, Monday to Sunday, with each day's date.
function thisWeek() {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayIndex);
  return SHORT_DAYS.map((label, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    return { label, date: d.getDate(), dayId: DAY_IDS[i], isToday: i === dayIndex };
  });
}

// One photo for each kind of day (free photos from Unsplash, 2026-10-10;
// any of them can be swapped for her own later). Upper body is checked
// before Pilates because Wednesday's Izzy video is called "Pilates by Izzy".
// Her own pictures (2026-10-12), one for each of her days, Monday to Sunday.
// Only on her Home — they are of her. People who signed up keep the photos
// below.
// Tue and Fri are Pilates days, Wed is yoga (2026-10-23). Friday has her own
// red Pilates picture (her-pilates-fri.jpg; full size in
// public/workouts/originals/pilates-friday.png). New yellow Tuesday Pilates
// and purple Wednesday Yoga pictures (2026-10-29; full size in originals/
// as pilates-tuesday-yellow.png and yoga-wednesday-purple.png).
// 2026-10-30: yellow Tuesday Arms, lilac Wednesday Pilates and red Friday
// Pilates (originals/her-arms-tue.png, her-pilates-wed.png,
// her-pilates-fri-red.png).
// her-pilates-run.jpg, her-yoga-a.jpg and her-yoga-b.jpg are now unused, and so are her-pilates-tue.jpg,
// her-yoga-wed.jpg and her-pilates-fri.jpg; all are kept.
// 2026-12-08: Tue and Sun became Pilates, so they show her Pilates pictures;
// her-arms-tue.jpg and her-bike-swim.jpg are kept, just unused.
// Her pictures follow the week (2026-12-16): glute pictures on Mon, Wed, Fri.
// Each light day shows a Pilates picture with its own day name on it, or
// with no day name. Glutes B and C still read "Thursday" and "Saturday" —
// she has no Wednesday or Friday glute picture yet.
const HER_PICTURES = [
  '/workouts/her-glute-a.jpg', '/workouts/her-pilates-tue.jpg', '/workouts/her-glute-b.jpg',
  '/workouts/her-pilates-fri.jpg', '/workouts/her-glute-c.jpg', '/workouts/her-pilates-fri.jpg',
  '/workouts/her-pilates-fri.jpg',
];

function pictureFor(day) {
  const t = `${day.day} ${day.title}`;
  if (/Glutes/i.test(t)) return '/workouts/glutes.jpg';
  if (/Upper/i.test(t)) return '/workouts/upper.jpg';
  if (/Pilates|Yoga/i.test(t)) return '/workouts/pilates.jpg';
  if (/Bike|Swim/i.test(t)) return '/workouts/bike.jpg';
  return '/workouts/walk.jpg';
}

const RULE_BOARDS = [
  {
    title: 'No GODSSS',
    icon: '/rules/no-godsss.jpg',
    emoji: '🚫',
    tone: 'no',
    items: [
      ['G', 'Gluten', 'skip bread, pasta, flour'],
      ['O', 'Oils', 'steam, boil, bake, or dry sear'],
      ['D', 'Dairy', 'no milk or cheese — Greek yogurt only'],
      ['S', 'Sweet', 'fruit first, no added sugar'],
      ['S', 'Salty', 'keep seasoning light'],
      ['S', 'Stress', 'walk, breathe, sleep'],
    ],
  },
  {
    title: 'PFBS',
    icon: '/rules/pfbs.jpg',
    emoji: '✨',
    tone: 'yes',
    items: [
      ['P', 'Protein', 'beef, chicken, fish, eggs or tofu — any day'],
      ['F', 'Fruit', 'apple, banana, berries or papaya · 12 PM'],
      ['B', 'Bland', 'simple food, calm gut'],
      ['S', 'Small', 'steady portions'],
    ],
  },
  {
    title: 'SLOW',
    icon: '/rules/slow.jpg',
    emoji: '🐢',
    tone: 'yes',
    items: [
      ['S', 'Small bites', 'put the fork down'],
      ['L', 'Last meal', '5 PM plate. Nothing after'],
      ['O', 'Only 80%', 'light, not stuffed'],
      ['W', 'Walk', 'easy, every evening'],
    ],
  },
];

// Her original eight come first so entries already saved keep their mood.
// Then every face and reaction, then the hearts. `group` splits the picker.
const MOOD_CHOICES = [
  { id: 'happy', emoji: '😊', label: 'Happy', group: 'face' },
  { id: 'horny', emoji: '😘', label: 'Horny', group: 'face' },
  { id: 'angry', emoji: '😡', label: 'Angry', group: 'face' },
  { id: 'sad', emoji: '😢', label: 'Sad', group: 'face' },
  { id: 'scared', emoji: '😨', label: 'Scared', group: 'face' },
  { id: 'confused', emoji: '😵‍💫', label: 'Confused', group: 'face' },
  { id: 'calm', emoji: '🌙', label: 'Calm', group: 'face' },
  { id: 'delusional', emoji: '🦄', label: 'Delusional', group: 'face' },
  { id: 'grinning', emoji: '😀', label: 'Grinning', group: 'face' },
  { id: 'big-smile', emoji: '😃', label: 'Big smile', group: 'face' },
  { id: 'smiling-eyes', emoji: '😄', label: 'Smiling eyes', group: 'face' },
  { id: 'beaming', emoji: '😁', label: 'Beaming', group: 'face' },
  { id: 'laughing', emoji: '😆', label: 'Laughing', group: 'face' },
  { id: 'relieved-sweat', emoji: '😅', label: 'Relieved sweat', group: 'face' },
  { id: 'rolling-laughing', emoji: '🤣', label: 'Rolling laughing', group: 'face' },
  { id: 'tears-of-joy', emoji: '😂', label: 'Tears of joy', group: 'face' },
  { id: 'slight-smile', emoji: '🙂', label: 'Slight smile', group: 'face' },
  { id: 'upside-down', emoji: '🙃', label: 'Upside down', group: 'face' },
  { id: 'melting', emoji: '🫠', label: 'Melting', group: 'face' },
  { id: 'winking', emoji: '😉', label: 'Winking', group: 'face' },
  { id: 'angel', emoji: '😇', label: 'Angel', group: 'face' },
  { id: 'in-love', emoji: '🥰', label: 'In love', group: 'face' },
  { id: 'heart-eyes', emoji: '😍', label: 'Heart eyes', group: 'face' },
  { id: 'star-struck', emoji: '🤩', label: 'Star struck', group: 'face' },
  { id: 'kissing', emoji: '😗', label: 'Kissing', group: 'face' },
  { id: 'content', emoji: '☺️', label: 'Content', group: 'face' },
  { id: 'kiss', emoji: '😚', label: 'Kiss', group: 'face' },
  { id: 'kiss-smile', emoji: '😙', label: 'Kiss smile', group: 'face' },
  { id: 'happy-tear', emoji: '🥲', label: 'Happy tear', group: 'face' },
  { id: 'yummy', emoji: '😋', label: 'Yummy', group: 'face' },
  { id: 'tongue-out', emoji: '😛', label: 'Tongue out', group: 'face' },
  { id: 'cheeky', emoji: '😜', label: 'Cheeky', group: 'face' },
  { id: 'zany', emoji: '🤪', label: 'Zany', group: 'face' },
  { id: 'silly', emoji: '😝', label: 'Silly', group: 'face' },
  { id: 'money', emoji: '🤑', label: 'Money', group: 'face' },
  { id: 'hugging', emoji: '🤗', label: 'Hugging', group: 'face' },
  { id: 'giggle', emoji: '🤭', label: 'Giggle', group: 'face' },
  { id: 'gasp', emoji: '🫢', label: 'Gasp', group: 'face' },
  { id: 'peeking', emoji: '🫣', label: 'Peeking', group: 'face' },
  { id: 'shush', emoji: '🤫', label: 'Shush', group: 'face' },
  { id: 'thinking', emoji: '🤔', label: 'Thinking', group: 'face' },
  { id: 'salute', emoji: '🫡', label: 'Salute', group: 'face' },
  { id: 'zipped', emoji: '🤐', label: 'Zipped', group: 'face' },
  { id: 'doubtful', emoji: '🤨', label: 'Doubtful', group: 'face' },
  { id: 'neutral', emoji: '😐', label: 'Neutral', group: 'face' },
  { id: 'blank', emoji: '😑', label: 'Blank', group: 'face' },
  { id: 'speechless', emoji: '😶', label: 'Speechless', group: 'face' },
  { id: 'invisible', emoji: '🫥', label: 'Invisible', group: 'face' },
  { id: 'foggy', emoji: '😶‍🌫️', label: 'Foggy', group: 'face' },
  { id: 'smirk', emoji: '😏', label: 'Smirk', group: 'face' },
  { id: 'unamused', emoji: '😒', label: 'Unamused', group: 'face' },
  { id: 'eye-roll', emoji: '🙄', label: 'Eye roll', group: 'face' },
  { id: 'awkward', emoji: '😬', label: 'Awkward', group: 'face' },
  { id: 'exhale', emoji: '😮‍💨', label: 'Exhale', group: 'face' },
  { id: 'lying', emoji: '🤥', label: 'Lying', group: 'face' },
  { id: 'shaking', emoji: '🫨', label: 'Shaking', group: 'face' },
  { id: 'relieved', emoji: '😌', label: 'Relieved', group: 'face' },
  { id: 'pensive', emoji: '😔', label: 'Pensive', group: 'face' },
  { id: 'sleepy', emoji: '😪', label: 'Sleepy', group: 'face' },
  { id: 'drooling', emoji: '🤤', label: 'Drooling', group: 'face' },
  { id: 'sleeping', emoji: '😴', label: 'Sleeping', group: 'face' },
  { id: 'sick', emoji: '😷', label: 'Sick', group: 'face' },
  { id: 'fever', emoji: '🤒', label: 'Fever', group: 'face' },
  { id: 'hurt', emoji: '🤕', label: 'Hurt', group: 'face' },
  { id: 'nauseous', emoji: '🤢', label: 'Nauseous', group: 'face' },
  { id: 'throwing-up', emoji: '🤮', label: 'Throwing up', group: 'face' },
  { id: 'sneezing', emoji: '🤧', label: 'Sneezing', group: 'face' },
  { id: 'hot', emoji: '🥵', label: 'Hot', group: 'face' },
  { id: 'cold', emoji: '🥶', label: 'Cold', group: 'face' },
  { id: 'woozy', emoji: '🥴', label: 'Woozy', group: 'face' },
  { id: 'dizzy', emoji: '😵', label: 'Dizzy', group: 'face' },
  { id: 'mind-blown', emoji: '🤯', label: 'Mind blown', group: 'face' },
  { id: 'cowgirl', emoji: '🤠', label: 'Cowgirl', group: 'face' },
  { id: 'party', emoji: '🥳', label: 'Party', group: 'face' },
  { id: 'disguised', emoji: '🥸', label: 'Disguised', group: 'face' },
  { id: 'cool', emoji: '😎', label: 'Cool', group: 'face' },
  { id: 'nerdy', emoji: '🤓', label: 'Nerdy', group: 'face' },
  { id: 'curious', emoji: '🧐', label: 'Curious', group: 'face' },
  { id: 'unsure', emoji: '😕', label: 'Unsure', group: 'face' },
  { id: 'meh', emoji: '🫤', label: 'Meh', group: 'face' },
  { id: 'worried', emoji: '😟', label: 'Worried', group: 'face' },
  { id: 'frowning', emoji: '🙁', label: 'Frowning', group: 'face' },
  { id: 'down', emoji: '☹️', label: 'Down', group: 'face' },
  { id: 'surprised', emoji: '😮', label: 'Surprised', group: 'face' },
  { id: 'hushed', emoji: '😯', label: 'Hushed', group: 'face' },
  { id: 'astonished', emoji: '😲', label: 'Astonished', group: 'face' },
  { id: 'flushed', emoji: '😳', label: 'Flushed', group: 'face' },
  { id: 'pleading', emoji: '🥺', label: 'Pleading', group: 'face' },
  { id: 'holding-tears', emoji: '🥹', label: 'Holding tears', group: 'face' },
  { id: 'shocked', emoji: '😦', label: 'Shocked', group: 'face' },
  { id: 'anguished', emoji: '😧', label: 'Anguished', group: 'face' },
  { id: 'anxious', emoji: '😰', label: 'Anxious', group: 'face' },
  { id: 'disappointed', emoji: '😥', label: 'Disappointed', group: 'face' },
  { id: 'crying', emoji: '😭', label: 'Crying', group: 'face' },
  { id: 'screaming', emoji: '😱', label: 'Screaming', group: 'face' },
  { id: 'confounded', emoji: '😖', label: 'Confounded', group: 'face' },
  { id: 'persevering', emoji: '😣', label: 'Persevering', group: 'face' },
  { id: 'let-down', emoji: '😞', label: 'Let down', group: 'face' },
  { id: 'stressed', emoji: '😓', label: 'Stressed', group: 'face' },
  { id: 'weary', emoji: '😩', label: 'Weary', group: 'face' },
  { id: 'tired', emoji: '😫', label: 'Tired', group: 'face' },
  { id: 'yawning', emoji: '🥱', label: 'Yawning', group: 'face' },
  { id: 'frustrated', emoji: '😤', label: 'Frustrated', group: 'face' },
  { id: 'mad', emoji: '😠', label: 'Mad', group: 'face' },
  { id: 'cursing', emoji: '🤬', label: 'Cursing', group: 'face' },
  { id: 'naughty', emoji: '😈', label: 'Naughty', group: 'face' },
  { id: 'furious', emoji: '👿', label: 'Furious', group: 'face' },
  { id: 'love', emoji: '❤️', label: 'Love', group: 'heart' },
  { id: 'pink-heart', emoji: '🩷', label: 'Pink heart', group: 'heart' },
  { id: 'orange-heart', emoji: '🧡', label: 'Orange heart', group: 'heart' },
  { id: 'yellow-heart', emoji: '💛', label: 'Yellow heart', group: 'heart' },
  { id: 'green-heart', emoji: '💚', label: 'Green heart', group: 'heart' },
  { id: 'light-blue-heart', emoji: '🩵', label: 'Light blue heart', group: 'heart' },
  { id: 'blue-heart', emoji: '💙', label: 'Blue heart', group: 'heart' },
  { id: 'purple-heart', emoji: '💜', label: 'Purple heart', group: 'heart' },
  { id: 'brown-heart', emoji: '🤎', label: 'Brown heart', group: 'heart' },
  { id: 'black-heart', emoji: '🖤', label: 'Black heart', group: 'heart' },
  { id: 'grey-heart', emoji: '🩶', label: 'Grey heart', group: 'heart' },
  { id: 'white-heart', emoji: '🤍', label: 'White heart', group: 'heart' },
  { id: 'sparkling-heart', emoji: '💖', label: 'Sparkling heart', group: 'heart' },
  { id: 'growing-heart', emoji: '💗', label: 'Growing heart', group: 'heart' },
  { id: 'beating-heart', emoji: '💓', label: 'Beating heart', group: 'heart' },
  { id: 'revolving-hearts', emoji: '💞', label: 'Revolving hearts', group: 'heart' },
  { id: 'two-hearts', emoji: '💕', label: 'Two hearts', group: 'heart' },
  { id: 'cupid', emoji: '💘', label: 'Cupid', group: 'heart' },
  { id: 'heart-gift', emoji: '💝', label: 'Heart gift', group: 'heart' },
  { id: 'heart', emoji: '💟', label: 'Heart', group: 'heart' },
  { id: 'heart-exclamation', emoji: '❣️', label: 'Heart exclamation', group: 'heart' },
  { id: 'heart-on-fire', emoji: '❤️‍🔥', label: 'Heart on fire', group: 'heart' },
  { id: 'healing-heart', emoji: '❤️‍🩹', label: 'Healing heart', group: 'heart' },
  { id: 'broken-heart', emoji: '💔', label: 'Broken heart', group: 'heart' },
];

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function loadChecks() {
  try {
    const s = JSON.parse(localStorage.getItem('gp_today_checks'));
    if (s && s.date === todayKey()) return s.checked || {};
  } catch {
    // Local daily checks are optional.
  }
  return {};
}

function loadNotebook() {
  try {
    const s = JSON.parse(localStorage.getItem('gp_daily_notebook'));
    // Notes and the checklist persist across days (and sync across devices);
    // we intentionally do NOT reset on a date change. Each diary page keeps its
    // own createdAt date for display.
    if (s) {
      return normalizeNotebookData(s);
    }
  } catch {
    // Local notebook data is optional.
  }
  return createEmptyNotebook();
}

function saveNotebook(data) {
  try {
    localStorage.setItem('gp_daily_notebook', JSON.stringify({ date: todayKey(), ...data }));
    return true;
  } catch {
    // Storage can fail if the browser quota is full.
  }
  return false;
}

function makeNotebookId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function createNotebookPage(seed = {}) {
  const now = new Date().toISOString();
  return {
    id: seed.id || makeNotebookId('page'),
    title: seed.title ?? '',
    note: seed.note || '',
    images: Array.isArray(seed.images) ? seed.images : [],
    mood: seed.mood || '',
    albumId: seed.albumId || '',
    pinned: Boolean(seed.pinned),
    // Extra side-by-side columns for comparing things. 1 = plain page.
    // `note` is always column one; `notes` holds columns two to four, and is
    // kept even when fewer columns are shown, so nothing written is lost.
    columns: [2, 3, 4].includes(seed.columns) ? seed.columns : 1,
    notes: Array.isArray(seed.notes) ? seed.notes.slice(0, 3).map(n => (typeof n === 'string' ? n : '')) : [],
    userCreated: Boolean(seed.userCreated),
    createdAt: seed.createdAt || now,
    updatedAt: seed.updatedAt || seed.createdAt || now,
  };
}

function createChecklistItem(seed = {}) {
  return {
    id: seed.id || makeNotebookId('check'),
    text: seed.text || '',
    done: Boolean(seed.done),
    pinned: Boolean(seed.pinned),
    createdAt: seed.createdAt || new Date().toISOString(),
    completedAt: seed.completedAt || '',
  };
}

function createChecklist(seed = {}) {
  const now = new Date().toISOString();
  return {
    id: seed.id || makeNotebookId('list'),
    title: seed.title ?? '',
    items: Array.isArray(seed.items) ? seed.items.map(createChecklistItem) : [],
    createdAt: seed.createdAt || now,
    updatedAt: seed.updatedAt || seed.createdAt || now,
  };
}

// An album is a named stack of diary pages. Pages point at it by albumId.
function createAlbum(seed = {}) {
  const now = new Date().toISOString();
  return {
    id: seed.id || makeNotebookId('album'),
    title: seed.title ?? '',
    createdAt: seed.createdAt || now,
    updatedAt: seed.updatedAt || seed.createdAt || now,
  };
}

function createEmptyNotebook() {
  return {
    pages: [],
    activePageId: '',
    checklists: [],
    activeChecklistId: '',
    albums: [],
    deleted: {},
    updatedAt: '',
  };
}

// A page counts as hers the moment it holds ANYTHING — a line of writing, a
// mood, a photo, or just a name she typed at the top. The title matters as much
// as the rest: a page called "Groceries" with nothing under it yet is a page
// she made on purpose, and it has to survive being closed and reopened.
function pageHasDiaryContent(page) {
  return Boolean(
    noteText(page.note).trim() ||
    (Array.isArray(page.notes) && page.notes.some(n => noteText(n).trim())) ||
    (page.title || '').trim() ||
    page.mood ||
    (Array.isArray(page.images) && page.images.length > 0)
  );
}

// The only page ever swept away is one the app generated by itself and that
// has stayed completely blank ever since. Older saves predate the userCreated
// flag, so they arrive with it false; the content test above is what stops
// those being mistaken for throwaway pages and deleted. Nothing she has
// written is ever removed here — that is hers to do, and only hers.
function isLegacyAutoPage(page) {
  return !page.userCreated && !pageHasDiaryContent(page);
}

function normalizeNotebookData(raw = {}) {
  const legacyPage = raw.note || raw.mood || (Array.isArray(raw.images) && raw.images.length > 0)
    ? createNotebookPage({
        title: 'Today',
        note: raw.note || '',
        images: raw.images || [],
        mood: raw.mood || '',
        createdAt: raw.createdAt || raw.updatedAt,
        updatedAt: raw.updatedAt,
      })
    : null;

  const pages = Array.isArray(raw.pages) && raw.pages.length > 0
    ? raw.pages.map(page => createNotebookPage(page)).filter(page => !isLegacyAutoPage(page))
    : (legacyPage ? [legacyPage] : []);
  const activePageId = pages.some(page => page.id === raw.activePageId)
    ? raw.activePageId
    : (pages[0]?.id || '');

  // Checklists support multiple named lists. Migrate the old single `checklist`
  // array (one list per device) into the new `checklists` shape so existing
  // items are never lost when the app updates on any device.
  const checklists = Array.isArray(raw.checklists) && raw.checklists.length > 0
    ? raw.checklists.map(createChecklist)
    : (Array.isArray(raw.checklist) && raw.checklist.length > 0
        ? [createChecklist({ title: '', items: raw.checklist })]
        : []);
  const activeChecklistId = checklists.some(list => list.id === raw.activeChecklistId)
    ? raw.activeChecklistId
    : (checklists[0]?.id || '');

  return {
    pages,
    activePageId,
    checklists,
    activeChecklistId,
    albums: Array.isArray(raw.albums) ? raw.albums.map(createAlbum) : [],
    deleted: (raw.deleted && typeof raw.deleted === 'object') ? raw.deleted : {},
    updatedAt: raw.updatedAt || '',
  };
}

function stampNotebookUpdate(patch) {
  return { ...patch, updatedAt: new Date().toISOString() };
}

// Record that something was deleted, so merging with another gadget's copy
// does not resurrect it. See mergeNotebook.js — the tombstones expire on their
// own after two months.
function tombstone(prev, ...ids) {
  const at = new Date().toISOString();
  const deleted = { ...(prev.deleted || {}) };
  ids.filter(Boolean).forEach(id => { deleted[id] = at; });
  return deleted;
}

function formatNotebookSavedAt(value) {
  if (!value) return 'Not saved yet';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Saved today';
  return `Saved ${d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })} at ${d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

function formatDiaryDate(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return 'Today';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

// Auto-categorization for checklist items. Each item is matched (case-insensitive,
// whole-word-ish substring) against these keyword sets in order; the first match
// wins, and anything unrecognised falls into "Other". Order here is also the order
// categories appear in the checklist.
const CHECKLIST_CATEGORIES = [
  { id: 'fruits', label: 'Fruits', emoji: '🍎', keywords: ['apple','banana','orange','mango','grape','grapes','berry','berries','strawberry','blueberry','pineapple','papaya','watermelon','melon','kiwi','peach','pear','plum','cherry','lemon','lime','avocado','coconut','dragon fruit','guava','lychee','fruit'] },
  { id: 'veggies', label: 'Vegetables', emoji: '🥦', keywords: ['broccoli','spinach','carrot','carrots','lettuce','cabbage','cauliflower','cucumber','tomato','tomatoes','onion','garlic','potato','sweet potato','squash','eggplant','pepper','peppers','celery','kale','zucchini','mushroom','mushrooms','beans','peas','corn','ginger','veg','veggie','veggies','vegetable','salad','okra','asparagus'] },
  { id: 'protein', label: 'Protein', emoji: '🍗', keywords: ['chicken','beef','pork','fish','salmon','sardine','sardines','tuna','shrimp','prawn','egg','eggs','tofu','tempeh','turkey','bacon','ham','sausage','meat','protein','steak','lamb','crab','squid'] },
  { id: 'dairy', label: 'Dairy', emoji: '🧀', keywords: ['milk','cheese','yogurt','yoghurt','butter','cream','ice cream'] },
  { id: 'grains', label: 'Grains & Carbs', emoji: '🍞', keywords: ['rice','bread','pasta','noodle','noodles','oats','oatmeal','quinoa','flour','cereal','cracker','crackers','tortilla','bun','bagel'] },
  { id: 'beverages', label: 'Beverages', emoji: '🥤', keywords: ['water','coffee','tea','juice','soda','wine','beer','drink','smoothie','coconut water','matcha','kombucha'] },
  { id: 'snacks', label: 'Snacks', emoji: '🍫', keywords: ['chips','chocolate','cookie','cookies','candy','nuts','almond','almonds','walnut','walnuts','popcorn','biscuit','granola','snack','chia'] },
  { id: 'skincare', label: 'Skincare', emoji: '🧴', keywords: ['sunscreen','spf','niacinamide','retinol','serum','moisturizer','moisturiser','cleanser','toner','cream','face wash','vitamin c','hyaluronic','exfoliant','micellar','eye cream','skincare','sheet mask'] },
  { id: 'makeup', label: 'Makeup', emoji: '💄', keywords: ['lipstick','lip tint','foundation','concealer','mascara','eyeliner','eyeshadow','blush','powder','primer','brow','highlighter','setting spray','makeup','lip balm','bb cream','cushion'] },
  { id: 'haircare', label: 'Hair Care', emoji: '💇', keywords: ['shampoo','conditioner','hair oil','hair mask','hairspray','hair serum','scalp','comb','hair tie','hair'] },
  { id: 'personal', label: 'Personal Care', emoji: '🪥', keywords: ['toothpaste','toothbrush','floss','deodorant','soap','body wash','razor','shaving','lotion','perfume','cotton','pads','tampon','wipes','sanitizer','nail'] },
  { id: 'household', label: 'Household', emoji: '🏠', keywords: ['detergent','dish soap','sponge','tissue','tissues','toilet paper','paper towel','trash bag','cleaner','bleach','fabric softener','broom','candle','battery','batteries','light bulb','foil','plastic wrap','ziplock','laundry','cleaning'] },
  { id: 'health', label: 'Health & Pharmacy', emoji: '💊', keywords: ['vitamin','supplement','medicine','paracetamol','ibuprofen','bandage','plaster','collagen','probiotic','magnesium','psyllium','melatonin','painkiller','multivitamin'] },
];
const OTHER_CATEGORY = { id: 'other', label: 'Other', emoji: '📦' };

function categorizeChecklistItem(text) {
  const t = ` ${String(text || '').toLowerCase()} `;
  for (const cat of CHECKLIST_CATEGORIES) {
    if (cat.keywords.some(k => t.includes(k))) return cat;
  }
  return OTHER_CATEGORY;
}

// Group a list of items into ordered category buckets, keeping pinned items first
// inside each category. Only non-empty categories are returned, in CHECKLIST_CATEGORIES
// order with "Other" last.
function groupChecklistByCategory(items) {
  const buckets = new Map();
  items.forEach(item => {
    const cat = categorizeChecklistItem(item.text);
    if (!buckets.has(cat.id)) buckets.set(cat.id, { cat, items: [] });
    buckets.get(cat.id).items.push(item);
  });
  const order = [...CHECKLIST_CATEGORIES, OTHER_CATEGORY];
  return order
    .filter(cat => buckets.has(cat.id))
    .map(cat => ({
      cat,
      items: buckets.get(cat.id).items.sort((a, b) => Number(b.pinned) - Number(a.pinned)),
    }));
}

// Small line icons for the notebook's buttons. They take the button's colour.
function NbIcon({ name }) {
  const paths = {
    trash: <><path d="M4 7h16" /><path d="M9 7V4.5h6V7" /><path d="M6.5 7l1 12.5h9l1-12.5" /><path d="M10 11v5.5M14 11v5.5" /></>,
    album: <><rect x="4" y="8" width="16" height="12" rx="2.5" /><path d="M6.5 5h11M9 2.5h6" /></>,
    select: <><circle cx="12" cy="12" r="8.5" /><path d="M8.3 12.2l2.5 2.5 5-5.2" /></>,
    close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
    ungroup: <><rect x="3.5" y="9" width="10" height="10" rx="2" /><path d="M10.5 5h8a2 2 0 0 1 2 2v8" /></>,
    expand: <><path d="M14 4h6v6" /><path d="M20 4l-6.5 6.5" /><path d="M10 20H4v-6" /><path d="M4 20l6.5-6.5" /></>,
    shrink: <><path d="M20 10h-6V4" /><path d="M14 10l6.5-6.5" /><path d="M4 14h6v6" /><path d="M10 14l-6.5 6.5" /></>,
    pin: <><path d="M9 3.5h6l-1 6 3.5 3.5h-11L10 9.5z" /><path d="M12 13v7.5" /></>,
    out: <><path d="M14 4.5h4.5A1.5 1.5 0 0 1 20 6v12a1.5 1.5 0 0 1-1.5 1.5H14" /><path d="M4 12h10M8.5 7.5L4 12l4.5 4.5" /></>,
  };
  return (
    <svg className="nb-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

function DailyNotebook() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('notes');
  const [diaryEditorOpen, setDiaryEditorOpen] = useState(false);
  const [checklistEditorOpen, setChecklistEditorOpen] = useState(false);
  const [moodPickerOpen, setMoodPickerOpen] = useState(false);
  const [data, setData] = useState(loadNotebook);
  const [draftItem, setDraftItem] = useState('');
  const [storageState, setStorageState] = useState('saved');
  // The Save button: writes straight away and says so for a moment.
  const [justSaved, setJustSaved] = useState(false);
  const justSavedTimerRef = useRef(null);
  const didMountRef = useRef(false);
  // Long-press (~0.6s) arms a delete option on a checklist card or item.
  const longPressRef = useRef({ timer: null, fired: false });
  const [armedListId, setArmedListId] = useState(null);
  const [armedItemId, setArmedItemId] = useState(null);
  // Diary: hold an entry (or tap the select icon) to pick several at once,
  // then delete them or stack them into an album.
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [openAlbumId, setOpenAlbumId] = useState('');
  const [albumMenuOpen, setAlbumMenuOpen] = useState(false);
  // Which column is opened big (0-3), or null for all side by side.
  const [expandedCol, setExpandedCol] = useState(null);
  // Talk instead of type (2026-10-08): each writing box has a mic. What she
  // says is added after what is already in that box, as she says it. It uses
  // the same one listening session as Meals, so the phone asks at most once
  // while the app is open.
  const [talkCol, setTalkCol] = useState(null);
  const [talkNote, setTalkNote] = useState('');
  const talkBaseRef = useRef('');
  const talkBaseTextRef = useRef('');
  const talkColRef = useRef(0);
  const colRefs = useRef([]);
  // Caps Lock from the writing tools, read by every writing box.
  const capsRef = useRef(false);
  const talk = useDictation(heard => {
    const before = talkBaseTextRef.current;
    const next = appendSpeech(talkBaseRef.current, joinSpeech(before, heard), before);
    if (talkColRef.current === 0) updateNote(next);
    else updateColumnNote(talkColRef.current, next);
  });
  function toggleTalk(i, currentText) {
    if (talk.listening) {
      talk.stop();
      if (talkCol === i) return;
    }
    if (!talk.supported) {
      setTalkNote('Talking is not offered here. Tap the 🎤 on your keyboard instead.');
      return;
    }
    setTalkNote('');
    talkColRef.current = i;
    talkBaseRef.current = String(currentText || '');
    talkBaseTextRef.current = noteText(currentText).replace(/\s+$/, '');
    setTalkCol(i);
    showRichCursorAtEnd(colRefs.current[i], true);
    talk.start();
  }


  // While the notebook is open, only the notebook scrolls — not the homepage.
  useEffect(() => {
    if (!open) return undefined;
    const was = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = was; };
  }, [open]);

  // Writing on every keystroke meant serializing the whole notebook — every
  // page, every list, every photo — between one letter and the next, which is
  // what made typing feel slow. Waiting until she pauses writes once instead
  // of once per character. The pending write is flushed if the component goes
  // away or the app is backgrounded, so nothing is ever left unsaved.
  const saveTimerRef = useRef(null);
  const pendingRef = useRef(null);

  const flushSave = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingRef.current) {
      const ok = saveNotebook(pendingRef.current);
      pendingRef.current = null;
      setStorageState(ok ? 'saved' : 'error');
    }
  }, []);

  useEffect(() => {
    // Skip the initial mount: `data` was just loaded from storage. Saving it
    // back here would stamp a new timestamp on an unchanged blob and push it
    // for nothing. Only persist once she actually edits something.
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    pendingRef.current = data;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(flushSave, 400);
  }, [data, flushSave]);

  useEffect(() => {
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', flushSave);
    return () => {
      window.removeEventListener('pagehide', flushSave);
      document.removeEventListener('visibilitychange', flushSave);
      flushSave();
    };
  }, [flushSave]);

  // A note arriving from another gadget used to reset this whole screen: the
  // panel snapped shut, the page she was reading changed, and a half-typed
  // checklist item vanished. Now the incoming copy is merged into what is
  // already on screen, so her notes simply appear alongside her own and
  // nothing she is in the middle of is disturbed.
  useEffect(() => {
    const onRemote = () => {
      const stored = localStorage.getItem('gp_daily_notebook');
      if (!stored) return;
      setData(prev => {
        const merged = mergeNotebookBlobs(JSON.stringify(prev), stored);
        try {
          return normalizeNotebookData(JSON.parse(merged));
        } catch {
          return prev;
        }
      });
    };
    window.addEventListener('gp-remote-sync', onRemote);
    return () => window.removeEventListener('gp-remote-sync', onRemote);
  }, []);

  useEffect(() => {
    setData(prev => {
      const pages = prev.pages.filter(page => !isLegacyAutoPage(page));
      if (pages.length === prev.pages.length) return prev;
      return stampNotebookUpdate({
        ...prev,
        pages,
        activePageId: pages.some(page => page.id === prev.activePageId) ? prev.activePageId : (pages[0]?.id || ''),
      });
    });
  }, []);

  useEffect(() => () => {
    clearTimeout(justSavedTimerRef.current);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = e => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open]);

  const currentPage = data.pages.find(page => page.id === data.activePageId) || data.pages[0];
  const currentChecklist = data.checklists.find(list => list.id === data.activeChecklistId) || data.checklists[0];

  // The blinking cursor follows her words while she talks (needs currentPage,
  // so it sits after it).
  const talkingText = talk.listening
    ? (talkCol === 0 ? currentPage?.note : currentPage?.notes?.[(talkCol || 1) - 1]) : null;
  useEffect(() => {
    if (talkCol == null) return;
    showRichCursorAtEnd(colRefs.current[talkCol], talk.listening);
  }, [talkingText, talk.listening, talkCol]);

  function updateCurrentPage(patch) {
    setData(prev => {
      const activePageId = prev.pages.some(page => page.id === prev.activePageId)
        ? prev.activePageId
        : prev.pages[0]?.id;
      if (!activePageId) return prev;
      const now = new Date().toISOString();
      return stampNotebookUpdate({
        ...prev,
        activePageId,
        pages: prev.pages.map(page => page.id === activePageId ? { ...page, ...patch, updatedAt: now } : page),
      });
    });
  }

  function updateNote(note) {
    updateCurrentPage({ note });
  }

  // Column 2, 3 or 4 of a page split for comparing.
  function updateColumnNote(index, text) {
    const notes = [...(currentPage?.notes || [])];
    while (notes.length < index) notes.push('');
    notes[index - 1] = text;
    updateCurrentPage({ notes });
  }

  // 1 is a plain page (the default); 2, 3 or 4 split it for comparing.
  function pickColumns(n) {
    if ((currentPage?.columns || 1) === n) return;
    setExpandedCol(null);
    updateCurrentPage({ columns: n });
  }

  function addNotebookPage() {
    const page = createNotebookPage({ userCreated: true, albumId: openAlbumId });
    setData(prev => stampNotebookUpdate({
      ...prev,
      pages: [...prev.pages, page],
      activePageId: page.id,
    }));
    setMoodPickerOpen(false);
    setDiaryEditorOpen(true);
  }

  function selectNotebookPage(id) {
    setData(prev => ({ ...prev, activePageId: id }));
    setMoodPickerOpen(false);
    setExpandedCol(null);
    setDiaryEditorOpen(true);
  }

  function closeEditor() {
    if (talk.listening) talk.stop();
    setMoodPickerOpen(false);
    setExpandedCol(null);
    setDiaryEditorOpen(false);
    setChecklistEditorOpen(false);
  }

  async function deleteCurrentPage() {
    if (!currentPage) return;
    const name = currentPage.title ? `"${currentPage.title}"` : 'this entry';
    if (!(await ask(`Delete ${name}? This cannot be undone.`, { yes: 'Delete', danger: true }))) return;
    setData(prev => {
      const pages = prev.pages.filter(page => page.id !== prev.activePageId);
      return stampNotebookUpdate({
        ...prev,
        pages,
        deleted: tombstone(prev, prev.activePageId),
        activePageId: pages[0]?.id || '',
      });
    });
    setMoodPickerOpen(false);
    setDiaryEditorOpen(false);
  }

  function updateMood(mood) {
    updateCurrentPage({ mood });
    setMoodPickerOpen(false);
  }

  // Apply a change to the items of the currently-open checklist, stamping it so
  // last-write-wins sync carries the edit to every device.
  function updateActiveChecklist(mapItems) {
    setData(prev => {
      const activeId = prev.checklists.some(list => list.id === prev.activeChecklistId)
        ? prev.activeChecklistId
        : prev.checklists[0]?.id;
      if (!activeId) return prev;
      const now = new Date().toISOString();
      return stampNotebookUpdate({
        ...prev,
        activeChecklistId: activeId,
        checklists: prev.checklists.map(list => list.id === activeId
          ? { ...list, items: mapItems(list.items), updatedAt: now }
          : list),
      });
    });
  }

  function addChecklist() {
    const list = createChecklist();
    setData(prev => stampNotebookUpdate({
      ...prev,
      checklists: [...prev.checklists, list],
      activeChecklistId: list.id,
    }));
    setChecklistEditorOpen(true);
  }

  function selectChecklist(id) {
    setData(prev => ({ ...prev, activeChecklistId: id }));
    setChecklistEditorOpen(true);
  }

  function deleteChecklistById(id) {
    setData(prev => {
      const checklists = prev.checklists.filter(list => list.id !== id);
      return stampNotebookUpdate({
        ...prev,
        checklists,
        deleted: tombstone(prev, id),
        activeChecklistId: prev.activeChecklistId === id ? (checklists[0]?.id || '') : prev.activeChecklistId,
      });
    });
    setArmedListId(null);
    if (id === data.activeChecklistId) setChecklistEditorOpen(false);
  }

  // Press-and-hold (~0.6s) to reveal a delete option on a card or item.
  function startLongPress(kind, id) {
    clearTimeout(longPressRef.current.timer);
    longPressRef.current.fired = false;
    longPressRef.current.timer = setTimeout(() => {
      longPressRef.current.fired = true;
      if (kind === 'list') { setArmedListId(id); setArmedItemId(null); }
      else { setArmedItemId(id); setArmedListId(null); }
      try { navigator.vibrate?.(15); } catch { /* haptics optional */ }
    }, 600);
  }
  function cancelLongPress() {
    clearTimeout(longPressRef.current.timer);
    longPressRef.current.timer = null;
  }
  // Returns true if a long-press just fired, so the tap that follows is ignored.
  function consumedLongPress() {
    if (longPressRef.current.fired) {
      longPressRef.current.fired = false;
      return true;
    }
    return false;
  }
  function disarmDelete() {
    setArmedListId(null);
    setArmedItemId(null);
  }

  // Everything already saves by itself a moment after typing stops. The Save
  // button writes it this instant and confirms it, so she can see it worked.
  function saveNow() {
    flushSave();
    setJustSaved(true);
    clearTimeout(justSavedTimerRef.current);
    justSavedTimerRef.current = setTimeout(() => setJustSaved(false), 2000);
  }

  const saveButton = (
    <button
      type="button"
      className={`nb-save-btn${justSaved && storageState !== 'error' ? ' is-saved' : ''}${storageState === 'error' ? ' is-error' : ''}`}
      onClick={saveNow}
      aria-live="polite"
    >
      {storageState === 'error' ? 'Not saved' : (justSaved ? 'Saved ✓' : 'Save')}
    </button>
  );

  // ── Selecting diary entries, and albums ──
  function stopSelecting() {
    setSelecting(false);
    setSelectedIds([]);
    setAlbumMenuOpen(false);
  }

  function toggleSelected(id) {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }

  // Hold an entry to start selecting, with that entry already picked.
  function startEntryPress(id) {
    if (selecting) return;
    clearTimeout(longPressRef.current.timer);
    longPressRef.current.fired = false;
    longPressRef.current.timer = setTimeout(() => {
      longPressRef.current.fired = true;
      setSelecting(true);
      setSelectedIds([id]);
      try { navigator.vibrate?.(15); } catch { /* haptics optional */ }
    }, 500);
  }

  function tapEntry(id) {
    if (consumedLongPress()) return;
    if (selecting) toggleSelected(id);
    else selectNotebookPage(id);
  }

  // Move pages in or out of an album. Each moved page is stamped so the move
  // reaches the other gadgets.
  function setPagesAlbum(prev, ids, albumId) {
    const now = new Date().toISOString();
    return prev.pages.map(page => ids.includes(page.id) ? { ...page, albumId, updatedAt: now } : page);
  }

  // Pin puts entries at the top. If every picked entry is already pinned,
  // the same button unpins them.
  function pinSelected() {
    if (!selectedIds.length) return;
    const ids = selectedIds;
    setData(prev => {
      const picked = prev.pages.filter(page => ids.includes(page.id));
      const pinned = !picked.every(page => page.pinned);
      const now = new Date().toISOString();
      return stampNotebookUpdate({
        ...prev,
        pages: prev.pages.map(page => ids.includes(page.id) ? { ...page, pinned, updatedAt: now } : page),
      });
    });
    stopSelecting();
  }

  async function deleteSelected() {
    const n = selectedIds.length;
    if (!n) return;
    const what = n === 1 ? 'this entry' : `these ${n} entries`;
    if (!(await ask(`Delete ${what}? This cannot be undone.`, { yes: 'Delete', danger: true }))) return;
    const ids = selectedIds;
    setData(prev => {
      const pages = prev.pages.filter(page => !ids.includes(page.id));
      return stampNotebookUpdate({
        ...prev,
        pages,
        deleted: tombstone(prev, ...ids),
        activePageId: pages.some(page => page.id === prev.activePageId) ? prev.activePageId : (pages[0]?.id || ''),
      });
    });
    stopSelecting();
  }

  function makeAlbumFromSelected() {
    if (!selectedIds.length) return;
    const album = createAlbum();
    const ids = selectedIds;
    setData(prev => stampNotebookUpdate({
      ...prev,
      albums: [...(prev.albums || []), album],
      pages: setPagesAlbum(prev, ids, album.id),
    }));
    stopSelecting();
    setOpenAlbumId(album.id);
  }

  function addSelectedToAlbum(albumId) {
    if (!selectedIds.length) return;
    const ids = selectedIds;
    const now = new Date().toISOString();
    setData(prev => stampNotebookUpdate({
      ...prev,
      albums: prev.albums.map(album => album.id === albumId ? { ...album, updatedAt: now } : album),
      pages: setPagesAlbum(prev, ids, albumId),
    }));
    stopSelecting();
    setOpenAlbumId(albumId);
  }

  async function takeSelectedOutOfAlbum() {
    const n = selectedIds.length;
    if (!n) return;
    const what = n === 1 ? 'this entry' : `these ${n} entries`;
    if (!(await ask(`Take ${what} out of the album? They stay in your diary.`, { yes: 'Take out' }))) return;
    const ids = selectedIds;
    setData(prev => stampNotebookUpdate({ ...prev, pages: setPagesAlbum(prev, ids, '') }));
    stopSelecting();
  }

  function renameAlbum(id, title) {
    const now = new Date().toISOString();
    setData(prev => stampNotebookUpdate({
      ...prev,
      albums: prev.albums.map(album => album.id === id ? { ...album, title, updatedAt: now } : album),
    }));
  }

  async function ungroupAlbum(id) {
    const album = data.albums.find(a => a.id === id);
    const name = album?.title ? `"${album.title}"` : 'this album';
    if (!(await ask(`Remove ${name}? The entries inside stay in your diary.`, { yes: 'Remove album', danger: true }))) return;
    setData(prev => {
      const inside = prev.pages.filter(page => page.albumId === id).map(page => page.id);
      return stampNotebookUpdate({
        ...prev,
        albums: prev.albums.filter(a => a.id !== id),
        pages: setPagesAlbum(prev, inside, ''),
        deleted: tombstone(prev, id),
      });
    });
    stopSelecting();
    setOpenAlbumId('');
  }

  function updateChecklistTitle(title) {
    setData(prev => {
      const activeId = prev.checklists.some(list => list.id === prev.activeChecklistId)
        ? prev.activeChecklistId
        : prev.checklists[0]?.id;
      if (!activeId) return prev;
      const now = new Date().toISOString();
      return stampNotebookUpdate({
        ...prev,
        activeChecklistId: activeId,
        checklists: prev.checklists.map(list => list.id === activeId
          ? { ...list, title, updatedAt: now }
          : list),
      });
    });
  }

  function addChecklistItem(e) {
    e.preventDefault();
    const text = draftItem.trim();
    if (!text) return;
    updateActiveChecklist(items => [...items, createChecklistItem({ text })]);
    setDraftItem('');
  }

  // Ticking crosses an item out and leaves it there. It used to vanish 3
  // seconds later without being marked as deleted, so another gadget's copy
  // brought it straight back. Now only her own delete removes an item.
  function toggleChecklistItem(id) {
    const item = currentChecklist?.items.find(entry => entry.id === id);
    if (!item) return;
    const now = new Date().toISOString();
    updateActiveChecklist(items => items.map(entry => entry.id === id
      ? { ...entry, done: !entry.done, completedAt: entry.done ? '' : now, updatedAt: now }
      : entry));
  }

  function togglePinChecklistItem(id) {
    updateActiveChecklist(items => items.map(item => item.id === id ? { ...item, pinned: !item.pinned } : item));
  }

  // One change: the item goes from every list and is remembered as deleted,
  // so no other gadget can bring it back.
  function deleteChecklistItem(id) {
    const now = new Date().toISOString();
    setData(prev => stampNotebookUpdate({
      ...prev,
      deleted: tombstone(prev, id),
      checklists: prev.checklists.map(list => list.items.some(item => item.id === id)
        ? { ...list, items: list.items.filter(item => item.id !== id), updatedAt: now }
        : list),
    }));
  }

  const albums = data.albums || [];
  const openAlbum = albums.find(album => album.id === openAlbumId) || null;
  const albumIds = new Set(albums.map(album => album.id));
  const visibleAlbums = openAlbum ? [] : albums;
  const shownPages = openAlbum
    ? data.pages.filter(page => page.albumId === openAlbum.id)
    : data.pages.filter(page => !albumIds.has(page.albumId));
  // Pinned entries sit at the top, before albums and the rest.
  const pinnedPages = shownPages.filter(page => page.pinned);
  const visiblePages = [...pinnedPages, ...shownPages.filter(page => !page.pinned)];
  const pickedPages = data.pages.filter(page => selectedIds.includes(page.id));
  const allPickedPinned = pickedPages.length > 0 && pickedPages.every(page => page.pinned);

  function renderEntryCard(page) {
    const mood = MOOD_CHOICES.find(choice => choice.id === page.mood);
    const picked = selectedIds.includes(page.id);
    return (
      <button
        key={page.id}
        type="button"
        className={`daily-page-card${!selecting && page.id === data.activePageId ? ' active' : ''}${picked ? ' is-picked' : ''}`}
        onClick={() => tapEntry(page.id)}
        onPointerDown={() => startEntryPress(page.id)}
        onPointerUp={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onPointerCancel={cancelLongPress}
        onContextMenu={e => e.preventDefault()}
        aria-pressed={selecting ? picked : undefined}
      >
        {selecting && <span className="nb-tick" aria-hidden="true">{picked ? '✓' : ''}</span>}
        <strong>{page.pinned && <span className="nb-pin-mark" aria-label="Pinned"><NbIcon name="pin" /></span>}{page.title || 'Title'}</strong>
        <span>{mood ? `${mood.emoji} ${mood.label}` : 'No mood yet'}</span>
        <small>{formatNotebookSavedAt(page.updatedAt)}</small>
      </button>
    );
  }

  const checklistItems = currentChecklist?.items || [];
  const checkedCount = checklistItems.filter(item => item.done).length;
  const checklistGroups = groupChecklistByCategory(checklistItems);
  const currentMood = MOOD_CHOICES.find(choice => choice.id === currentPage?.mood);
  const offlineSaveText = storageState === 'saved'
    ? 'Saved offline on this device'
    : 'Could not save. Storage may be full.';

  return (
    <>
      <button
        type="button"
        className="daily-notebook-launcher splash-item"
        onClick={() => {
          setOpen(true);
          closeEditor();
          stopSelecting();
        }}
        aria-label="Open daily notebook"
      >
        <span className="daily-notebook-launcher-icon" aria-hidden="true">
          <span className="notebook-cover">
            <span className="notebook-sparkle notebook-sparkle-one" />
            <span className="notebook-sparkle notebook-sparkle-two" />
            <span className="notebook-heart" />
          </span>
          <span className="notebook-pages" />
          <span className="notebook-binding" />
        </span>
      </button>

      {open && createPortal(
        <div
          className="daily-notebook-overlay"
          role="presentation"
          onClick={() => setOpen(false)}
          onTouchStart={e => e.stopPropagation()}
          onTouchEnd={e => e.stopPropagation()}
        >
          <div
            className="daily-notebook"
            role="dialog"
            aria-modal="true"
            aria-label="Daily notebook"
            onClick={e => e.stopPropagation()}
          >
            <div className="daily-notebook-top">
              <div>
                <div className="daily-plan-label">Daily Notebook</div>
                <div className="daily-notebook-title">
                  {mode === 'notes'
                    ? (diaryEditorOpen ? (currentPage?.title || 'Title') : (openAlbum ? (openAlbum.title || 'Album') : 'Diary'))
                    : (checklistEditorOpen ? (currentChecklist?.title || 'Untitled list') : 'Checklists')}
                </div>
              </div>
              <button type="button" className="daily-notebook-close" onClick={() => setOpen(false)} aria-label="Close daily notebook">
                ×
              </button>
            </div>

            <div className="daily-notebook-options" role="tablist" aria-label="Notebook type">
              <button
                type="button"
                className={`daily-notebook-option daily-notebook-option-notes${mode === 'notes' ? ' active' : ''}`}
                onClick={() => {
                  setMode('notes');
                  closeEditor();
                  stopSelecting();
                }}
              >
                <span>Diary</span>
                <small>Write in your diary</small>
              </button>
              <button
                type="button"
                className={`daily-notebook-option daily-notebook-option-checklist${mode === 'checklist' ? ' active' : ''}`}
                onClick={() => {
                  setMode('checklist');
                  closeEditor();
                  stopSelecting();
                }}
              >
                <span>Checklist</span>
                <small>Make a check-off list</small>
              </button>
            </div>

            {mode === 'notes' ? (
              <div className="daily-note-panel">
                <div className={`daily-note-workspace${diaryEditorOpen ? ' editor-open' : ' pages-only'}`}>
                  <aside className={`daily-pages-board${selecting ? ' is-selecting' : ''}`} aria-label="Diary entries">
                    {openAlbum && !selecting && (
                      <div className="nb-album-head">
                        <button type="button" className="nb-icon-btn" onClick={() => setOpenAlbumId('')} aria-label="Back to all entries">
                          <span aria-hidden="true">‹</span>
                        </button>
                        <input
                          className="nb-album-title"
                          type="text"
                          value={openAlbum.title}
                          onChange={e => renameAlbum(openAlbum.id, e.target.value)}
                          placeholder="Album name"
                          autoFocus={!openAlbum.title}
                          aria-label="Album name"
                        />
                        <button type="button" className="nb-icon-btn danger" onClick={() => ungroupAlbum(openAlbum.id)} aria-label="Remove album, keep its entries" title="Remove album">
                          <NbIcon name="ungroup" />
                        </button>
                      </div>
                    )}
                    <div className="daily-pages-board-top">
                      {selecting ? (
                        <>
                          <span>{selectedIds.length} selected</span>
                          <div className="nb-actions">
                            {openAlbum ? (
                              <button type="button" className="nb-icon-btn" onClick={takeSelectedOutOfAlbum} disabled={!selectedIds.length} aria-label="Take out of album" title="Take out of album">
                                <NbIcon name="out" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={`nb-icon-btn${albumMenuOpen ? ' is-on' : ''}`}
                                onClick={() => { if (data.albums.length) setAlbumMenuOpen(o => !o); else makeAlbumFromSelected(); }}
                                disabled={!selectedIds.length}
                                aria-label="Put in an album"
                                aria-expanded={data.albums.length ? albumMenuOpen : undefined}
                                title="Put in an album"
                              >
                                <NbIcon name="album" />
                              </button>
                            )}
                            <button
                              type="button"
                              className="nb-icon-btn"
                              onClick={pinSelected}
                              disabled={!selectedIds.length}
                              aria-label={allPickedPinned ? 'Unpin' : 'Pin to top'}
                              title={allPickedPinned ? 'Unpin' : 'Pin to top'}
                            >
                              <NbIcon name="pin" />
                            </button>
                            <button type="button" className="nb-icon-btn danger" onClick={deleteSelected} disabled={!selectedIds.length} aria-label="Delete selected" title="Delete">
                              <NbIcon name="trash" />
                            </button>
                            <button type="button" className="nb-icon-btn" onClick={stopSelecting} aria-label="Stop selecting" title="Done">
                              <NbIcon name="close" />
                            </button>
                          </div>
                          {albumMenuOpen && (
                            <div className="nb-album-menu" role="menu" aria-label="Choose an album">
                              <button type="button" role="menuitem" onClick={makeAlbumFromSelected}>＋ New album</button>
                              {data.albums.map(album => (
                                <button key={album.id} type="button" role="menuitem" onClick={() => addSelectedToAlbum(album.id)}>
                                  {album.title || 'Untitled album'}
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <span>{openAlbum ? `${visiblePages.length} ${visiblePages.length === 1 ? 'entry' : 'entries'}` : 'Entries'}</span>
                          <div className="nb-actions">
                            {visiblePages.length > 0 && (
                              <button type="button" className="nb-icon-btn" onClick={() => { setSelecting(true); setSelectedIds([]); }} aria-label="Select entries" title="Select">
                                <NbIcon name="select" />
                              </button>
                            )}
                            <button type="button" className="daily-page-add" onClick={addNotebookPage} aria-label="Add new entry">
                              +
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="daily-page-list">
                      {visiblePages.length === 0 && visibleAlbums.length === 0 && (
                        <div className="daily-page-empty">
                          {openAlbum ? 'This album is empty — tap ＋ to write in it.' : 'No entries yet — tap ＋ to write one.'}
                        </div>
                      )}
                      {pinnedPages.map(page => renderEntryCard(page))}
                      {visibleAlbums.map(album => {
                        const count = data.pages.filter(page => page.albumId === album.id).length;
                        return (
                          <button
                            key={album.id}
                            type="button"
                            className="daily-page-card nb-album-card"
                            onClick={() => setOpenAlbumId(album.id)}
                          >
                            <strong>{album.title || 'Untitled album'}</strong>
                            <span><NbIcon name="album" /> {count} {count === 1 ? 'entry' : 'entries'}</span>
                            <small>{formatNotebookSavedAt(album.updatedAt)}</small>
                          </button>
                        );
                      })}
                      {visiblePages.filter(page => !page.pinned).map(page => renderEntryCard(page))}
                    </div>
                  </aside>

                  {diaryEditorOpen && currentPage && (
                  <section className="daily-note-editor">
                    <div className="nb-editor-top">
                      <div className="nb-editor-left">
                        <button type="button" className="daily-note-back" onClick={closeEditor}>
                          ‹ Back
                        </button>
                        {saveButton}
                      </div>
                      <div className="nb-actions">
                        <button type="button" className="nb-icon-btn danger" onClick={deleteCurrentPage} aria-label="Delete this entry" title="Delete entry">
                          <NbIcon name="trash" />
                        </button>
                      </div>
                    </div>

                    <div className="daily-note-title-row">
                      <input
                        className="daily-page-title-input"
                        type="text"
                        value={currentPage?.title || ''}
                        onChange={e => updateCurrentPage({ title: e.target.value })}
                        placeholder="Title"
                      />
                      <div className="daily-note-meta">
                        <span className="daily-note-date">{formatDiaryDate(currentPage?.updatedAt)}</span>
                        <button
                          type="button"
                          className={`daily-note-current-mood${currentMood ? ' has-mood' : ''}${moodPickerOpen ? ' is-open' : ''}`}
                          onClick={() => setMoodPickerOpen(open => !open)}
                          aria-expanded={moodPickerOpen}
                          aria-label={currentMood ? `Mood: ${currentMood.label}. Tap to change.` : 'Choose a mood'}
                        >
                          {currentMood ? `${currentMood.emoji} ${currentMood.label}` : '＋ Mood'}
                        </button>
                      </div>
                    </div>

                    {moodPickerOpen && (
                      <div className="daily-mood-row nb-mood-picker" aria-label="Mood choices">
                        {[['face', 'Faces'], ['heart', 'Hearts']].map(([group, heading]) => (
                          <div key={group} className="nb-mood-group">
                            <div className="nb-mood-heading">{heading}</div>
                            <div className="nb-mood-grid">
                              {MOOD_CHOICES.filter(mood => mood.group === group).map(mood => (
                                <button
                                  key={mood.id}
                                  type="button"
                                  className={`daily-mood-chip${currentPage?.mood === mood.id ? ' active' : ''}`}
                                  onClick={() => updateMood(mood.id)}
                                  aria-label={mood.label}
                                  title={mood.label}
                                >
                                  <span>{mood.emoji}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <NoteToolbar
                      columns={currentPage?.columns || 1}
                      onPickColumns={pickColumns}
                      editors={() => colRefs.current}
                      capsRef={capsRef}
                    />

                    {(currentPage?.columns || 1) > 1 ? (
                      <div className={`nb-columns nb-columns-${currentPage.columns}${expandedCol !== null ? ' is-expanded' : ''}`}>
                        {Array.from({ length: currentPage.columns }, (_, i) => i).map(i => {
                          if (expandedCol !== null && expandedCol !== i) return null;
                          const big = expandedCol === i;
                          return (
                            <div key={i} className="nb-col">
                              <RichNote
                                key={`${currentPage.id}-${i}`}
                                editorRef={el => { colRefs.current[i] = el; }}
                                capsRef={capsRef}
                                value={i === 0 ? (currentPage.note || '') : (currentPage.notes?.[i - 1] || '')}
                                onChange={html => (i === 0 ? updateNote(html) : updateColumnNote(i, html))}
                                placeholder={`Column ${i + 1}`}
                              />
                              <button
                                type="button"
                                className="nb-col-expand"
                                onClick={() => setExpandedCol(big ? null : i)}
                                aria-label={big ? `Show all columns` : `Make column ${i + 1} bigger`}
                                title={big ? 'Show all columns' : 'Make bigger'}
                              >
                                <NbIcon name={big ? 'shrink' : 'expand'} />
                              </button>
                              <button
                                type="button"
                                className={`nb-mic${talk.listening && talkCol === i ? ' is-on' : ''}`}
                                onClick={() => toggleTalk(i, i === 0 ? currentPage.note : currentPage.notes?.[i - 1])}
                                aria-pressed={talk.listening && talkCol === i}
                                aria-label={talk.listening && talkCol === i ? 'Stop listening' : 'Talk instead of typing'}
                                title={talk.listening && talkCol === i ? 'Stop' : 'Talk'}
                              >
                                {talk.listening && talkCol === i ? <span className="nb-mic-stop" aria-hidden="true" /> : (
                                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <rect x="9" y="3" width="6" height="11" rx="3" />
                                    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
                                  </svg>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="nb-col nb-col-single">
                        <RichNote
                          key={currentPage.id}
                          editorRef={el => { colRefs.current[0] = el; }}
                          capsRef={capsRef}
                          value={currentPage?.note || ''}
                          onChange={updateNote}
                          placeholder={talk.listening ? 'Listening… say what is on your mind' : 'Write or tap 🎤 to talk...'}
                          label="Your entry"
                        />
                        <button
                                type="button"
                                className={`nb-mic${talk.listening && talkCol === 0 ? ' is-on' : ''}`}
                                onClick={() => toggleTalk(0, currentPage?.note)}
                                aria-pressed={talk.listening && talkCol === 0}
                                aria-label={talk.listening && talkCol === 0 ? 'Stop listening' : 'Talk instead of typing'}
                                title={talk.listening && talkCol === 0 ? 'Stop' : 'Talk'}
                              >
                                {talk.listening && talkCol === 0 ? <span className="nb-mic-stop" aria-hidden="true" /> : (
                                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <rect x="9" y="3" width="6" height="11" rx="3" />
                                    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
                                  </svg>
                                )}
                              </button>
                      </div>
                    )}
                    {(talk.error || talkNote) && <div className="nb-talk-note" role="status">{talk.error || talkNote}</div>}
                  </section>
                  )}
                </div>
              </div>
            ) : (
              <div className="daily-check-panel">
                <div className={`daily-note-workspace${checklistEditorOpen ? ' editor-open' : ' pages-only'}`}>
                  <aside className="daily-pages-board" aria-label="Your checklists">
                    <div className="daily-pages-board-top">
                      <span>Lists</span>
                      <button type="button" className="daily-page-add" onClick={addChecklist} aria-label="Add new checklist">
                        +
                      </button>
                    </div>
                    <div className="daily-page-list">
                      {data.checklists.length === 0 && (
                        <div className="daily-page-empty">No lists yet — tap ＋ to make one.</div>
                      )}
                      {data.checklists.map(list => {
                        const done = list.items.filter(item => item.done).length;
                        const armed = armedListId === list.id;
                        return (
                          <div key={list.id} className={`daily-page-card-wrap${armed ? ' armed' : ''}`}>
                            <button
                              type="button"
                              className={`daily-page-card${list.id === data.activeChecklistId ? ' active' : ''}`}
                              onClick={() => { if (consumedLongPress()) return; disarmDelete(); selectChecklist(list.id); }}
                              onPointerDown={() => startLongPress('list', list.id)}
                              onPointerUp={cancelLongPress}
                              onPointerLeave={cancelLongPress}
                              onPointerCancel={cancelLongPress}
                              onContextMenu={e => e.preventDefault()}
                            >
                              <strong>{list.title || 'Untitled list'}</strong>
                              <span>{list.items.length ? `${done}/${list.items.length} done` : 'Empty list'}</span>
                              <small>{formatNotebookSavedAt(list.updatedAt)}</small>
                            </button>
                            {armed && (
                              <div className="daily-delete-pop" role="dialog" aria-label={`Delete ${list.title || 'this list'}?`}>
                                <span>Delete this list?</span>
                                <div className="daily-delete-pop-btns">
                                  <button type="button" className="daily-delete-confirm" onClick={() => deleteChecklistById(list.id)}>Delete</button>
                                  <button type="button" className="daily-delete-cancel" onClick={disarmDelete}>Cancel</button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </aside>

                  {checklistEditorOpen && currentChecklist && (
                  <section className="daily-note-editor daily-check-editor">
                    <div className="nb-editor-top">
                      <div className="nb-editor-left">
                        <button type="button" className="daily-note-back" onClick={closeEditor}>
                          ‹ Back
                        </button>
                        {saveButton}
                      </div>
                    </div>

                    <input
                      className="daily-page-title-input"
                      type="text"
                      value={currentChecklist.title || ''}
                      onChange={e => updateChecklistTitle(e.target.value)}
                      placeholder="List name"
                    />

                    <form className="daily-check-add" onSubmit={addChecklistItem}>
                      <input
                        type="text"
                        value={draftItem}
                        onChange={e => setDraftItem(e.target.value)}
                        placeholder="Add an item..."
                      />
                      <button type="submit">Add</button>
                    </form>
                    <div className="daily-check-count">{checkedCount}/{checklistItems.length} done</div>
                    <div className={`daily-note-save${storageState === 'error' ? ' is-error' : ''}`}>{offlineSaveText}</div>
                    <div className="daily-check-hint">Hold a list or item to delete. Categories sort automatically.</div>

                    {checklistItems.length === 0 ? (
                      <div className="daily-check-empty">No items yet.</div>
                    ) : (
                      <div className="daily-check-groups">
                        {checklistGroups.map(group => (
                          <div key={group.cat.id} className="daily-check-group">
                            <div className="daily-check-group-title">{group.cat.emoji} {group.cat.label}</div>
                            <div className="daily-check-group-items">
                              {group.items.map(item => {
                                const armed = armedItemId === item.id;
                                return (
                                  <div
                                    key={item.id}
                                    className={`daily-check-item${item.done ? ' done' : ''}${armed ? ' armed' : ''}`}
                                    onPointerDown={() => startLongPress('item', item.id)}
                                    onPointerUp={cancelLongPress}
                                    onPointerLeave={cancelLongPress}
                                    onPointerCancel={cancelLongPress}
                                    onContextMenu={e => e.preventDefault()}
                                  >
                                    <button type="button" className="daily-check-toggle" onPointerDown={e => e.stopPropagation()} onClick={() => { if (consumedLongPress()) return; toggleChecklistItem(item.id); }} aria-label={`Toggle ${item.text}`}>
                                      <span />
                                    </button>
                                    {/* Only the circle ticks an item; tapping or scrolling over the words does nothing. */}
                                    <span className="daily-check-text">
                                      {item.pinned && <em className="daily-check-pin-mark">Pinned</em>}
                                      {item.text}
                                    </span>
                                    <button type="button" className={`daily-check-pin${item.pinned ? ' active' : ''}`} onPointerDown={e => e.stopPropagation()} onClick={() => { if (consumedLongPress()) return; togglePinChecklistItem(item.id); }} aria-label={`${item.pinned ? 'Unpin' : 'Pin'} ${item.text}`}>
                                      Pin
                                    </button>
                                    {armed && (
                                      <div className="daily-item-delete-pop" onPointerDown={e => e.stopPropagation()}>
                                        <button type="button" className="daily-delete-confirm" onClick={() => { deleteChecklistItem(item.id); setArmedItemId(null); }}>Delete</button>
                                        <button type="button" className="daily-delete-cancel" onClick={() => setArmedItemId(null)} aria-label="Cancel">✕</button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

// A workout ticked today before the 1,000-workout record existed is still
// real: carry it over once, quietly, so today is not lost from the count.
function loadChecksCarryingWorkout(today) {
  const checks = loadChecks();
  if (!checks.workout) return checks;
  const log = loadWorkouts();
  const key = workoutDayKey();
  if (!log.days[key]) saveWorkouts(logWorkout(log, key, today.day?.split(' · ')[1] || today.title));
  const next = { ...checks };
  delete next.workout;
  try { localStorage.setItem('gp_today_checks', JSON.stringify({ date: todayKey(), checked: next })); } catch { /* optional */ }
  return next;
}

// ─── HOME (her layout, 2026-10-10) ──────────────────────────────────────
// The week, today's workout as a picture, then today's plan — titles only.
// Workouts live here now; there is no separate Workouts button.

function WeekStrip({ onOpen }) {
  return (
    <div className="home-week splash-item" role="list" aria-label="This week">
      {thisWeek().map(d => (
        <button
          key={d.dayId}
          type="button"
          role="listitem"
          className={`home-week-day${d.isToday ? ' is-today' : ''}`}
          onClick={() => onOpen(d.dayId)}
          aria-label={`${d.label} ${d.date}${d.isToday ? ', today' : ''} — open the workout`}
          aria-current={d.isToday ? 'date' : undefined}
        >
          <span className="home-week-lbl">{d.label}</span>
          <span className="home-week-num">{d.date}</span>
        </button>
      ))}
    </div>
  );
}

function TodayPicture({ today, owner, onOpen }) {
  const name = today.day?.split(' · ')[1] || today.title;
  const mine = owner ? HER_PICTURES[dayIndex] : null;
  return (
    <button type="button" className={`home-pic splash-item${mine ? ' is-hers' : ''}`} onClick={onOpen} aria-label={`Today: ${name} — open the workout`}>
      <img src={mine || pictureFor(today)} alt="" loading="eager" className={mine ? 'is-hers' : undefined} />
      <span className="home-pic-shade" aria-hidden="true" />
      <span className="home-pic-text">
        <span className="home-pic-kicker">Today</span>
        <span className="home-pic-name">{name}</span>
      </span>
    </button>
  );
}

// Her day, in order (2026-10-12).
const PLAN_ITEMS = [
  { id: 'sunbell',   title: 'Sun & Bell',         icon: '🔔' },
  { id: 'stretch',   title: 'Stretch',            icon: '🤸' },
  { id: 'journal',   title: 'Coffee & Journal',   icon: '☕' },
  { id: 'guasha',    title: 'Gua Sha',            icon: '💆' },
  { id: 'workout',   title: 'Workout',            icon: '💪' },
  { id: 'eat',       title: 'Eat',                icon: '🍽️' },
  { id: 'deepwork',  title: 'Deep Work',          icon: '💻' },
  { id: 'walk',      title: 'Walk',               icon: '🚶' },
  { id: 'winddown',  title: 'Sunset: Wind Down',  icon: '🌅' },
]

// Her own list (2026-10-12): she can add a step or delete one. Saved in
// gp_plan_items and synced; until she changes it, the list is PLAN_ITEMS.
const PLAN_KEY = 'gp_plan_items';
const stampNow = () => Date.now();
function loadPlanItems() {
  try {
    const v = JSON.parse(localStorage.getItem(PLAN_KEY) || 'null');
    if (v && Array.isArray(v.items)) return v;
  } catch { /* fall back to her default list */ }
  return { items: PLAN_ITEMS.map((it, i) => ({ ...it, pos: i })), deleted: {} };
}
function savePlanItems(v) {
  try { localStorage.setItem(PLAN_KEY, JSON.stringify(v)); } catch { /* kept for this visit */ }
}

// Ticks are read from storage on every change, so a tick from another gadget
// (or a new day starting while the app was open) is never overwritten.
function saveTick(id, on) {
  const cur = (() => { try { return JSON.parse(localStorage.getItem('gp_today_checks') || 'null'); } catch { return null; } })();
  const same = cur && cur.date === todayKey();
  const next = {
    date: todayKey(),
    checked: { ...(same ? cur.checked : {}), [id]: on },
    at: { ...(same ? cur.at : {}), [id]: Date.now() },
  };
  try { localStorage.setItem('gp_today_checks', JSON.stringify(next)); } catch { /* in memory only */ }
  return next.checked;
}

// Hold-and-drag reordering for a list (2026-10-12). A short hold (about a
// third of a second) picks the step up; moving the finger before that is a
// normal scroll. While held, the page does not scroll and pull-to-refresh
// stays out of the way. A mouse works the same, with a hold too.
const HOLD_MS = 320;
function useDragOrder(list, onDrop, onHold) {
  const [order, setOrder] = useState(null);       // ids while dragging
  const [draggingId, setDraggingId] = useState(null);
  const els = useRef(new Map());
  const st = useRef(null);
  const dropped = useRef(0);
  const listRef = useRef(list);
  const dropRef = useRef(onDrop);
  const holdRef = useRef(onHold);
  useEffect(() => { listRef.current = list; dropRef.current = onDrop; holdRef.current = onHold; });

  const byId = new Map(list.map(it => [it.id, it]));
  const items = order ? order.map(id => byId.get(id)).filter(Boolean) : list;

  function end(commit) {
    const s = st.current;
    st.current = null;
    document.body.classList.remove('gp-dragging');
    if (!s) return;
    clearTimeout(s.timer);
    if (s.active) {
      dropped.current = Date.now();
      // Held and let go without moving it: that's a hold, not a drag.
      if (commit && !s.moved) holdRef.current?.(s.id);
      const now = listRef.current;
      if (commit && s.order.join() !== now.map(it => it.id).join()) {
        const map = new Map(now.map(it => [it.id, it]));
        dropRef.current(s.order.map(id => map.get(id)).filter(Boolean));
      }
    }
    setOrder(null); setDraggingId(null);
  }

  useEffect(() => {
    // While a step is held, stop the page from scrolling under the finger.
    const block = e => { if (st.current?.active) e.preventDefault(); };
    window.addEventListener('touchmove', block, { passive: false });
    return () => window.removeEventListener('touchmove', block);
  }, []);

  // Finger and mouse share the same three steps.
  function start(id, x, y) {
    const s = { id, x, y, active: false, order: listRef.current.map(it => it.id) };
    s.timer = setTimeout(() => {
      s.active = true;
      document.body.classList.add('gp-dragging');
      try { navigator.vibrate?.(10); } catch { /* not on iPhone */ }
      setOrder(s.order); setDraggingId(id);
    }, HOLD_MS);
    st.current = s;
  }
  function moveTo(x, y) {
    const s = st.current;
    if (!s) return;
    if (!s.active) {
      if (Math.abs(x - s.x) > 8 || Math.abs(y - s.y) > 8) { clearTimeout(s.timer); st.current = null; }
      return;
    }
    // The step under the finger decides where the held one goes.
    let target = -1;
    s.order.forEach((other, k) => {
      const r = els.current.get(other)?.getBoundingClientRect();
      if (r && y >= r.top && y <= r.bottom) target = k;
    });
    const from = s.order.indexOf(s.id);
    if (target >= 0 && target !== from) {
      const next = [...s.order];
      next.splice(from, 1);
      next.splice(target, 0, s.id);
      s.order = next;
      s.moved = true;
      setOrder(next);
    }
  }

  function handlers(id) {
    return {
      onTouchStart: e => { if (e.touches.length === 1) start(id, e.touches[0].clientX, e.touches[0].clientY); },
      onTouchMove: e => moveTo(e.touches[0].clientX, e.touches[0].clientY),
      onTouchEnd: () => end(true),
      onTouchCancel: () => end(st.current?.active),
      onMouseDown: e => { if (e.button === 0) start(id, e.clientX, e.clientY); },
      onContextMenu: e => { if (st.current) e.preventDefault(); },
    };
  }

  useEffect(() => {
    // A mouse can wander off the step while dragging, so follow it everywhere.
    const mm = e => { if (st.current) moveTo(e.clientX, e.clientY); };
    const mu = () => { if (st.current) end(true); };
    window.addEventListener('mousemove', mm);
    window.addEventListener('mouseup', mu);
    return () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); };
  });

  return {
    items,
    draggingId,
    handlers,
    register: (id, el) => { if (el) els.current.set(id, el); else els.current.delete(id); },
    // The tap that ends a drag must not also tick the step.
    justDropped: () => Date.now() - dropped.current < 400,
  };
}

// Today's meals (2026-10-30), under Today's Plan: the plan she chose for
// today's kind of day (glute or light), or its first plan until she hearts
// one. Clicking it opens Meals → Days on that kind of day.
function TodayMeals({ onOpen, owner }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const refresh = () => setTick(n => n + 1);
    window.addEventListener('gp-remote-sync', refresh);
    return () => window.removeEventListener('gp-remote-sync', refresh);
  }, []);
  const wd = (new Date().getDay() + 6) % 7;
  const type = dayTypeOf(wd);
  const { plan, hearted } = type ? chosenPlan(type.id) : {};
  if (!type || !plan) return null;
  return (
    <button type="button" className="home-meals splash-item" onClick={() => onOpen(type.id)}>
      <img src={plan.image} alt="" />
      <span className="home-meals-text">
        <span className="home-meals-kicker">{WEEKDAY_NAMES[wd]}’s meals · {type.one}{owner && type.kcalGoal ? ` · goal ${type.kcalGoal.toLocaleString()}` : ''}</span>
        <b>{hearted ? '♥ ' : ''}{plan.name}</b>
        {plan.totals.kcal && <small>{plan.totals.kcal} · {plan.totals.protein}</small>}
        <span className="home-meals-times">{plan.meals.map(m => [m.time, m.name].filter(Boolean).join(' ')).join(' · ')}</span>
      </span>
      <span className="home-meals-go" aria-hidden="true">›</span>
    </button>
  );
}

function TodayPlan({ today, onCycle }) {
  const [checked, setChecked] = useState(() => loadChecksCarryingWorkout(today));
  const [plan, setPlan] = useState(loadPlanItems);
  const [adding, setAdding] = useState(false);
  // Hold a step (2026-10-26): the list turns into a picker with the held
  // step picked. Tap others to pick them too. On top: Edit (one step picked)
  // and Delete (all picked, asked once).
  const [picked, setPicked] = useState(null);    // null, or a Set of ids
  const picking = !!picked;
  const startPicking = id => { setPicked(new Set([id])); setEditing(null); setAdding(false); };
  const togglePick = id => setPicked(cur => {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const [editing, setEditing] = useState(null);  // null, or { id, title, icon }
  const startEditing = id => {
    const it = loadPlanItems().items.find(x => x.id === id);
    if (it) { setEditing({ id, title: it.title, icon: it.icon || '' }); setPicked(null); }
  };
  const [newTitle, setNewTitle] = useState('');
  const [newIcon, setNewIcon] = useState('✨');
  // The workout tick is the 1,000-workout record, not a daily check that is
  // forgotten at midnight.
  const { stats: workoutStats } = useWorkouts();

  // Refresh when another gadget ticks something off or changes the list, and
  // when the app comes back to the front (a new day may have started).
  useEffect(() => {
    const refresh = () => { setChecked(loadChecks()); setPlan(loadPlanItems()); };
    const onShow = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('gp-remote-sync', refresh);
    document.addEventListener('visibilitychange', onShow);
    return () => {
      window.removeEventListener('gp-remote-sync', refresh);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, []);

  function toggle(id) {
    if (id === 'workout') {
      if (workoutStats.doneToday) unmarkWorkout(); else markWorkout();
      return;
    }
    setChecked(saveTick(id, !loadChecks()[id]));
  }

  function addItem(e) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const cur = loadPlanItems();
    const pos = cur.items.reduce((m, it) => Math.max(m, Number(it.pos) || 0), -1) + 1;
    const id = `my-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const next = { ...cur, items: [...cur.items, { id, title, icon: newIcon.trim() || '✨', pos }] };
    savePlanItems(next); setPlan(next);
    setNewTitle(''); setNewIcon('✨'); setAdding(false);
  }

  // The new words are stamped, so they win on every gadget.
  function saveEdit(e) {
    e?.preventDefault();
    const title = editing?.title.trim();
    if (!title) return;
    const t = stampNow();
    const cur = loadPlanItems();
    const next = { ...cur, items: cur.items.map(x => (x.id === editing.id ? { ...x, title, icon: editing.icon.trim() || x.icon, at: t } : x)) };
    savePlanItems(next); setPlan(next); setEditing(null);
  }

  async function deletePicked() {
    const cur = loadPlanItems();
    const gone = cur.items.filter(x => picked.has(x.id));
    if (!gone.length) return;
    const text = gone.length === 1
      ? `Delete “${gone[0].title}” from Today’s Plan? It goes from every day, on every gadget.`
      : `Delete these ${gone.length} steps from Today’s Plan? They go from every day, on every gadget.`;
    if (!(await ask(text, { yes: 'Delete', danger: true }))) return;
    const t = stampNow();
    const fresh = loadPlanItems();
    const deleted = { ...fresh.deleted };
    gone.forEach(x => { deleted[x.id] = t; });
    const next = { items: fresh.items.filter(x => !picked.has(x.id)), deleted };
    savePlanItems(next); setPlan(next); setPicked(null);
  }

  async function deleteEditing() {
    const it = loadPlanItems().items.find(x => x.id === editing?.id);
    if (!it) { setEditing(null); return; }
    if (!(await ask(`Delete “${it.title}” from Today’s Plan? It goes from every day, on every gadget.`, { yes: 'Delete', danger: true }))) return;
    const fresh = loadPlanItems();
    const next = { items: fresh.items.filter(x => x.id !== it.id), deleted: { ...fresh.deleted, [it.id]: stampNow() } };
    savePlanItems(next); setPlan(next); setEditing(null);
  }

  // Hold a step and drag it (2026-10-12): the list reorders as she drags,
  // and on letting go the new order is saved and stamped, so it wins on every
  // gadget.
  function saveOrder(list) {
    const t = stampNow();
    const next = { ...loadPlanItems(), items: list.map((it, k) => ({ ...it, pos: k, at: t })) };
    savePlanItems(next); setPlan(next);
  }
  const drag = useDragOrder(plan.items, saveOrder, startPicking);

  const items = drag.items;
  const cyc = cycleToday();
  const isChecked = id => (id === 'workout' ? workoutStats.doneToday : !!checked[id]);
  const done = items.filter(it => isChecked(it.id)).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;

  return (
    <section className="home-plan splash-item" aria-label="Today's plan">
      <div className="home-plan-head">
        <h2 className="home-plan-title">Today&rsquo;s Plan</h2>
        <span className="home-plan-tools">
          <span className="home-plan-count">{done} of {items.length} · {pct}%</span>
          <button
            type="button"
            className={`home-plan-edit${adding ? ' on' : ''}`}
            onClick={() => { setAdding(a => !a); setEditing(null); setPicked(null); }}
            aria-expanded={adding}
            aria-label={adding ? 'Close' : 'Add a step'}
            title={adding ? 'Close' : 'Add a step'}
          >{adding ? '✕' : '＋'}</button>
        </span>
      </div>
      {/* Where she is in her cycle today (2026-10-26); opens Cycle. */}
      {cyc && (
        <button type="button" className="home-cycle" style={{ '--ph': cyc.color }} onClick={onCycle}>
          <span className="home-cycle-dot" aria-hidden="true" />
          <span className="home-cycle-name">{cyc.label}</span>
          <span className="home-cycle-day">{cyc.sub}</span>
          <span className="home-cycle-go" aria-hidden="true">›</span>
        </button>
      )}
      {adding && (
        <form className="home-plan-add" onSubmit={addItem}>
          <input className="home-plan-add-icon" value={newIcon} onChange={e => setNewIcon(e.target.value)} aria-label="Emoji" maxLength={4} />
          <input className="home-plan-add-title" value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="New step" aria-label="New step" autoFocus maxLength={40} />
          <button type="submit" disabled={!newTitle.trim()}>Add</button>
        </form>
      )}
      <div className="home-plan-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Done today">
        <span style={{ width: `${pct}%` }} />
      </div>
      {picking && (
        <div className="home-plan-pickbar">
          <button type="button" onClick={() => setPicked(null)}>Cancel</button>
          <button type="button" onClick={() => startEditing([...picked][0])} disabled={picked.size !== 1}>✎ Edit</button>
          <button type="button" className="home-plan-del" onClick={deletePicked} disabled={!picked.size}>Delete {picked.size || ''}</button>
        </div>
      )}
      <ul className={`home-plan-list${picking ? ' is-picking' : ''}`}>
        {items.map(it => (editing?.id === it.id ? (
          <li key={it.id} ref={el => drag.register(it.id, el)}>
            <form className="home-plan-editrow" onSubmit={saveEdit}>
              <input className="home-plan-add-icon" value={editing.icon} onChange={e => setEditing({ ...editing, icon: e.target.value })} aria-label="Icon" maxLength={4} />
              <input
                className="home-plan-add-title"
                value={editing.title}
                onChange={e => setEditing({ ...editing, title: e.target.value })}
                onKeyDown={e => { if (e.key === 'Escape') setEditing(null); }}
                aria-label="Step name"
                autoFocus
                maxLength={40}
              />
              <button type="submit" className="home-plan-edit-ok" disabled={!editing.title.trim()} aria-label="Save" title="Save">✓</button>
              <button type="button" className="home-plan-edit-del" onClick={deleteEditing} aria-label={`Delete ${it.title}`} title="Delete">
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2h9.2L17.5 7M10.2 10.5v5.5M13.8 10.5v5.5" /></svg>
              </button>
              <button type="button" className="home-plan-edit-x" onClick={() => setEditing(null)} aria-label="Close" title="Close">✕</button>
            </form>
          </li>
        ) : (
          <li
            key={it.id}
            ref={el => drag.register(it.id, el)}
            className={drag.draggingId === it.id ? 'is-dragging' : undefined}
            {...(editing || picking ? {} : drag.handlers(it.id))}
          >
            <button
              type="button"
              className={`home-plan-item${picking ? (picked.has(it.id) ? ' is-picked' : '') : isChecked(it.id) ? ' is-done' : ''}`}
              onClick={() => {
                if (drag.justDropped()) return;
                if (editing) { setEditing(null); return; }
                if (picking) togglePick(it.id); else toggle(it.id);
              }}
              aria-pressed={picking ? picked.has(it.id) : isChecked(it.id)}
              aria-label={picking ? `Pick ${it.title}` : undefined}
            >
              <span className="home-plan-ring" aria-hidden="true" />
              <span className="home-plan-name">{it.title}</span>
              <span className="home-plan-icon" aria-hidden="true">{it.icon}</span>
            </button>
          </li>
        )))}
      </ul>
    </section>
  );
}

// Three big pills, each with her own icon. Clicking one opens its page with
// what every letter stands for.
function RuleBoard() {
  const [open, setOpen] = useState(null);
  const board = RULE_BOARDS.find(b => b.title === open);

  useEffect(() => {
    if (!board) return;
    const onKey = e => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', onKey);
    const was = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = was; };
  }, [board]);

  return (
    <div className="rule-board-wrap splash-item">
      <div className="rule-pills">
        {RULE_BOARDS.map(b => (
          <button key={b.title} type="button" className={`rule-pill rule-pill-${b.tone}`} onClick={() => setOpen(b.title)} aria-label={b.title}>
            <img className="rule-pill-icon" src={b.icon} alt="" />
          </button>
        ))}
      </div>

      {board && createPortal(
        <div className="rule-sheet-backdrop" onClick={() => setOpen(null)}>
          <div className={`rule-sheet rule-column-${board.tone}`} role="dialog" aria-modal="true" aria-label={board.title} onClick={e => e.stopPropagation()}>
            <button type="button" className="rule-sheet-x" onClick={() => setOpen(null)} aria-label="Close">✕</button>
            <img className="rule-sheet-icon" src={board.icon} alt={board.title} />
            <div className="rule-cards">
              {board.items.map(([letter, title, note]) => (
                <div key={`${letter}-${title}`} className="rule-mini-card">
                  <span className="rule-mini-letter">{letter}</span>
                  <span className="rule-mini-copy">
                    <strong>{title}</strong>
                    <small>{note}</small>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

// DZ — DareZero, her challenges app, at /this on this same address so it
// shares her Google sign-in. A full page trip keeps her in the same
// home-screen app window.
async function offerDareZero() {
  const yes = await ask(
    'Add DareZero too? It’s a challenges app: 30- and 90-day challenges for your health, money and growth, with daily check-ins, streaks and progress photos. It’s a paid add-on, coming soon.',
    { yes: 'I’m interested', no: 'Not now' },
  );
  if (!yes) return;
  // Remember the interest on their profile (synced), so it can be offered
  // when DareZero opens to everyone. Nothing is charged or installed.
  try {
    const p = JSON.parse(localStorage.getItem('gp_profile') || '{}');
    localStorage.setItem('gp_profile', JSON.stringify({ ...p, dzInterest: new Date().toISOString() }));
  } catch { /* fine */ }
}

function DzLink({ owner }) {
  if (!owner) {
    return (
      <button type="button" className="goals-launcher dz-launcher splash-item" onClick={offerDareZero} aria-label="DareZero, a paid add-on">
        <img className="dz-logo" src="/dz-logo.png" alt="" />
      </button>
    );
  }
  return (
    <a className="goals-launcher dz-launcher splash-item" href="/this/" aria-label="Open DareZero">
      <img className="dz-logo" src="/dz-logo.png" alt="" />
    </a>
  );
}

export default function Hero({ onNavigate }) {
  const { days, owner } = usePlanDays();
  const today = days[dayIndex];
  const todayDayId = `day-${['monday','tuesday','wednesday','thursday','friday','saturday','sunday'][dayIndex]}`;

  return (
    <div className="hero hero-dashboard">
      <div className="hero-brand">
        {/* Goals on the left, the notebook on the right, the title between —
            the two side columns are equal, so the title sits dead centre. */}
        <div className="hero-title-row">
          <div className="hero-title-side hero-title-left">
            {/* Her "G" became DZ (2026-10-14): it opens DareZero. Her goals
                move to Biz. People who signed up get DZ too, but it asks
                whether they want DareZero, a paid add-on (price to come). */}
            <DzLink owner={owner} />
          </div>
          <h1 className="hero-brand-title"><em>Goddess</em>ed</h1>
          <div className="hero-title-side hero-title-right">
            <DailyNotebook />
          </div>
        </div>
      </div>

      <WeekStrip onOpen={dayId => onNavigate('workout', null, dayId)} />
      <TodayPicture today={today} owner={owner} onOpen={() => onNavigate('workout', null, todayDayId)} />



      <TodayPlan today={today} onCycle={() => onNavigate('cycle')} />
      <TodayMeals owner={owner} onOpen={type => onNavigate('meal', `days:${type}`)} />

      {/* Her own rules (No GODSSS, PFBS, SLOW) are hers. */}
      {owner && <RuleBoard />}
    </div>
  );
}
