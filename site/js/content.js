// Everything the interface says, and what each thing on the desk stands for. The scene and
// the interface both read this one file: change the words here and the List, the labels,
// the captions and the chat follow.
//
//   node    the object in the scene (blender/scene_*.py names it) that stands for a project
//   meta    the role, the year and the kind of project
//   summary  a line or two on what it is and what is in it
//   page    its case page, shown on the monitor (site/portfolio/case.html)
//
// Every sentence here was written for this study replica. Only the bare facts are the
// original's: his name and job title, the titles of the projects, the companies, the cat's
// name. Contact addresses are placeholders on purpose — put your own here.

export const PERSON = {
  name: "Raphael Alpert",
  role: "Web Communication Designer",
  based: "Looking for full-time and remote work",
  about: "Designs apps, interfaces and design systems for the web, and cares about the small details.",
};

export const INTRO = {
  text: "This is where I work. Each thing on the desk opens the work behind it.",
  hint: { desktop: "Pick anything", mobile: "Tap to look around" },
};

// A placeholder on the reserved example domain: put the real address here (and nowhere else).
export const EMAIL = "hello@example.com";

export const LINKS = [
  { label: "Email", href: `mailto:${EMAIL}` },
  { label: "LinkedIn", href: "https://www.linkedin.com/" },
  { label: "CV", href: "portfolio/cv.html" },
];

// listed in the order the List shows them
export const PROJECTS = [
  { id: "p1", cover: "models/covers/p1.webp", node: "desk_phone", title: "Yandex Plus Students", meta: "UX/UI design · 2025 · mobile app",
    summary: "A student edition of the Yandex Plus subscription: the value is shown up front and the way in is shorter.",
    page: "case.html?id=p1" },
  { id: "p5", cover: "models/covers/p5.webp", node: "desk_camera", title: "MidmanArt — Website Portfolio", meta: "Brand identity · web design",
    summary: "Identity and website for a film editor, built from the grammar of the cut.",
    page: "case.html?id=p5" },
  { id: "p4", cover: "models/covers/p4.webp", node: "desk_ticket_a", title: "Machol Shalem Website Redesign", meta: "UX/UI design · 2025 · website",
    summary: "A dance company's website rebuilt around one job: finding and buying a ticket without getting lost.",
    page: "case.html?id=p4" },
  { id: "p2", cover: "models/covers/p2.webp", node: "desk_sketchbook", title: "Yandex Plus User Flow Before Login", meta: "UX/UI design · 2025",
    summary: "What a new visitor sees before signing in, redesigned to lead with the offer and to drop a few steps.",
    page: "case.html?id=p2" },
  { id: "p3", cover: "models/covers/p3.webp", node: "desk_timer", title: "Genius Education", meta: "UX/UI design · 2025 · mobile app",
    summary: "A learning app shaped around a lesson a day and progress you can see.",
    page: "case.html?id=p3" },
  { id: "p6", cover: "models/covers/p6.webp", node: "desk_badge_card", title: "Digital MBA", meta: "UX/UI design · case study",
    summary: "A product design case study from the Digital MBA programme: research, strategy and the interface.",
    page: "case.html?id=p6" },
  { id: "p7", cover: "models/covers/p7.webp", node: "desk_stencil_plate", title: "Design System — Email Marketing", meta: "UX/UI design · 2025 · email design",
    summary: "A modular email design system for marketing campaigns: one set of blocks, one visual language.",
    page: "case.html?id=p7" },
];

// what the cursor label says over the other things that answer a click
export const LABELS = {
  "desk_laptop": "Chat about the desk",
  "desk_monitor": "The work",
  "desk_keyboard": "Try the keys",
  "wall_corkboard": "Free slots · book a call",
  "cat": "Tom · napping",
  "desk_headphones": "Headphones",
  "guitar": "Play the strings",
  "wall_gamepad": "Ready, player",
  "wall_keys": "Keys",
  "wall_pegboard": "Pegboard",
  "desk_ipad": "3D studies",
  lamp: "Switch the light",
  blinds: "Blinds",
};

// two prize figurines that stand on the pegboard's little shelf
export const AWARDS = {
  "wall_award_gold": { label: "Gold award · email design, 2025" },
  "wall_award_silver": { label: "Silver award · email design, 2025" },
};

// close-ups: which camera in the scene file looks at which thing
export const FOCUS = {
  "desk_phone": "CAM_Focus_phone", "desk_timer": "CAM_Focus_timer", "desk_ticket_a": "CAM_Focus_ticket", "desk_camera": "CAM_Focus_camera",
  "desk_badge_card": "CAM_Focus_badge", "desk_stencil_plate": "CAM_Focus_stencil", "desk_ipad": "CAM_Focus_tablet", "desk_sketchbook": "CAM_Focus_sketchbook",
  "desk_keyboard": "CAM_Focus_keyboard", "guitar": "CAM_Focus_guitar", "wall_pegboard": "CAM_Focus_pegboard", "wall_corkboard": "CAM_Focus_calendar",
  "desk_monitor": "CAM_Focus_monitor", "desk_laptop": "CAM_Focus_chat",
};

// the four lamps: the node that is clicked, and the light layer it switches
export const LAMPS = { "desk_monitor_bar": "screenbar", "desk_monitor_bar_led": "screenbar", "lamp_nightlight": "nightlight", "lamp_floor": "floor", "lamp_shelf": "shelf" };

// messages two objects "send" once the camera is close
export const MESSAGES = {
  "desk_phone": { from: "Yandex Plus · a notification", linkLabel: "View case →", case: "p1",
    text: "A subscription offer for students, with the price and the perk stated plainly. The case has the rest." },
  "desk_ticket_a": { from: "Machol Shalem · admission ticket", linkLabel: "View case →", case: "p4",
    text: "One ticket for a dance evening, and a website where getting it takes no thought at all. The case has the route." },
};

// personal projects: short 3D loops that play on the iPad (models/ipad/N.mp4)
export const PERSONAL = {
  from: "3D studies",
  heading: "After-hours 3D",
  about: "Little scenes modelled in Blender once the work day ends.",
  link: "See them on Instagram →",
  instagram: "https://www.instagram.com/",
  videos: [
    { src: "models/ipad/1.mp4", title: "The desk, circling", tools: "Blender · orbiting the scene" },
    { src: "models/ipad/2.mp4", title: "The amber dome", tools: "Blender · a lamp at night" },
    { src: "models/ipad/3.mp4", title: "Six strings", tools: "Blender · the guitar's neck" },
    { src: "models/ipad/4.mp4", title: "Tom, napping", tools: "Blender · a cat on a chair" },
  ],
};

// the calendar on the cork board. booking: a page of the mini-site (or any address) shown on the
// monitor; empty = the button writes an email
export const CALENDAR = {
  from: "Availability · this week",
  title: "Find a time",
  text: "Seven days of slots: the dark ones are gone, the rest are yours.",
  link: "Book a call →",                       // the sheet's button says the same
  booking: "book.html",
  email: `mailto:${EMAIL}?subject=A%20call`,
};

export const CREDITS = ["Every image, model and sound on this page was generated for this study replica."];

export const LIST = { toggle3d: "Desk", toggleList: "List", heading: "Selected work", open: "View case" };

export const HINTS = {
  home: { desktop: "Click the desk, a lamp or the blinds · drag to turn · wheel to zoom",
          mobile: "Tap the desk · slide to turn · two fingers to move · pinch to zoom" },
  focus: { desktop: "Drag to turn · wheel to zoom · right-click or Esc to go back", mobile: "Slide to turn · pinch to zoom" },
  screen: { desktop: "Click outside the screen to go back", mobile: "Tap outside the screen to go back" },
  keyboard: { desktop: "Use your keyboard or click the keys · right-click or Esc to go back", mobile: "Tap the keys · slide to turn" },
  pegboard: { desktop: "Move the photos wherever you like · right-click or Esc to go back", mobile: "Move the photos with your finger · slide beside them to turn" },
  guitar: { desktop: "Run the mouse along the strings · right-click or Esc to go back", mobile: "Tap a string · slide to turn" },
};

// The laptop's chat bot: a scripted conversation, no AI. Each answer may offer actions:
//   { label, show: "<node>" }  fly to that thing on the desk
//   { label, case: "<id>" }    show that case on the monitor
//   { label, site: true }      open the portfolio site on the monitor
//   { label, href: "<url>" }   follow a link
// Typed text is matched against `topics` by whole words; the topic with the most hits answers.
const WRITE = { label: "Write to him", href: `mailto:${EMAIL}` };
const RESUME = { label: "See the CV", href: "portfolio/cv.html" };
const NETWORK = { label: "LinkedIn", href: "https://www.linkedin.com/" };
const SITE = { label: "See his site", site: true };
const show = (label, node) => ({ label, show: node });
const theCase = (id) => ({ label: "View the case", case: id });
const PHONE = show("See the phone", "desk_phone");

export const CHAT = {
  title: "Ask the desk",
  status: "online",
  greeting: "Hello. I'm a script that knows this desk by heart: pick a question below, or write your own.",
  placeholder: "Type a question…",
  questions: [
    { q: "What is his job?",
      a: "He designs how products explain themselves on the web: the page that says what a thing is and the button that says what to do next.",
      actions: [SITE, RESUME] },
    { q: "Which companies has he worked for?",
      a: "Yandex, Mail.ru Group and GeekBrains, then his own clients. In-house he learned how big teams ship; on his own he learned to ship alone.",
      actions: [PHONE, RESUME] },
    { q: "Where should a newcomer start?",
      a: "With the phone on the mat: the student subscription. It even buzzes.",
      actions: [PHONE, theCase("p1")] },
    { q: "Did he make a design system?",
      a: "One, for email at Yandex Plus: a set of blocks and a single look for every campaign. The steel stencil is its stand-in.",
      actions: [show("See the stencil", "desk_stencil_plate"), theCase("p7")] },
    { q: "What does he work in?",
      a: "Figma for screens, Webflow to put them live, Cinema 4D and Blender in three dimensions. This desk is Blender and three.js.",
      actions: [show("See the badge", "desk_badge_card"), show("See the iPad", "desk_ipad")] },
    { q: "How does he go about a project?",
      a: "Understand, remove what gets in the way, then refine. The sketchbook follows one such flow across its pages.",
      actions: [show("See the sketchbook", "desk_sketchbook"), theCase("p2")] },
    { q: "Is he looking for a new role?",
      a: "Yes, full-time and remote. The cork board keeps his free slots.",
      actions: [show("See the calendar", "wall_corkboard"), WRITE] },
    { q: "What is the best way to contact him?",
      a: "Email. Or type HIRE on the keyboard: it has a few ideas.",
      actions: [WRITE, NETWORK] },
  ],
  topics: [
    { keys: [ "hi", "hello", "hey", "yo", "hiya", "howdy", "shalom", "привет", "greetings"],
      a: ["Come on in. Just step over the cables.", "Hello. The desk is all ears."] },
    { keys: [ "how are you", "how's it going", "what's up", "whats up", "mood"],
      a: ["Holding a steady frame rate, thanks.", "Fine, now that somebody opened the laptop instead of the lamp."] },
    { keys: [ "bot", "ai", "robot", "human", "real", "chatgpt", "claude", "machine"],
      a: ["A script with polite manners. The human takes email.", "Nothing neural in here, only lines. For anything unscripted, write to him."], actions: [WRITE] },
    { keys: [ "salary", "rate", "money", "pay", "price", "budget", "fee"],
      a: ["That is a conversation for people, not for a laptop.", "Ask him on a call. The cork board has the slots."], actions: [WRITE] },
    { keys: [ "hire", "hiring", "job", "role", "position", "available", "availability", "open", "vacancy", "opportunity"],
      a: "Full-time and remote both work. An email gets the fastest answer.", actions: [WRITE, RESUME] },
    { keys: [ "where", "location", "based", "city", "country", "timezone", "place"],
      a: "He works remotely. If you want the city outside, click the blinds." },
    { keys: [ "worked", "companies", "company", "employer", "mail ru", "mailru", "experience", "years", "background", "career", "employers"],
      a: "Yandex, Mail.ru Group and GeekBrains, plus his own clients. The CV sums it up on one page.", actions: [RESUME] },
    { keys: [ "geekbrains", "school"],
      a: "His first design role: GeekBrains, a school that lives online." },
    { keys: [ "freelance", "clients", "client", "contract", "independent"],
      a: "His own clients, from first sketch to launch. Two of them are on the desk: the camera and the tickets.",
      actions: [show("See the camera", "desk_camera"), show("See the tickets", "desk_ticket_a")] },
    { keys: [ "designer", "communication", "what does he do", "who is raphael", "trade"],
      a: "Design that explains: what a product is, why it matters, what comes next.", actions: [SITE, RESUME] },
    { keys: [ "cv", "resume", "résumé", "life story"],
      a: "One page, as promised.", actions: [RESUME] },
    { keys: [ "linkedin", "social"],
      a: "Go ahead.", actions: [NETWORK] },
    { keys: [ "email", "mail", "contact", "reach", "write", "phone", "call", "meet", "inbox"],
      a: "Write to him, or pick a slot on the cork board.", actions: [WRITE, show("See the calendar", "wall_corkboard")] },
    { keys: [ "tools", "figma", "stack", "software", "webflow", "sketch", "adobe", "kit"],
      a: "Figma, Adobe and Webflow, with Cinema 4D and Blender for 3D.",
      actions: [show("See the badge", "desk_badge_card"), show("See the iPad", "desk_ipad")] },
    { keys: [ "design system", "system", "components", "email design", "emails", "newsletter", "stencil", "components"],
      a: "The email system for Yandex Plus. The steel stencil on the desk stands for it.",
      actions: [show("See the stencil", "desk_stencil_plate"), theCase("p7")] },
    { keys: [ "student", "students", "subscription", "offer"],
      a: "Yandex Plus Students: a subscription that says plainly what students get for their money. The phone has it.",
      actions: [PHONE, theCase("p1")] },
    { keys: [ "yandex", "yandex plus", "plus"],
      a: "Three things there: the student subscription, the steps before login and the email system.",
      actions: [PHONE, show("See the sketchbook", "desk_sketchbook")] },
    { keys: [ "flow", "onboarding", "login", "signup", "funnel", "signup"],
      a: "Fewer steps and a clearer offer before login. The sketchbook shows it page by page.",
      actions: [show("See the sketchbook", "desk_sketchbook"), theCase("p2")] },
    { keys: [ "education", "learning", "edtech", "genius", "lesson", "pomodoro", "timer", "study"],
      a: "Genius Education, a learning app about focus. The timer on the desk keeps the time.",
      actions: [show("See the timer", "desk_timer"), theCase("p3")] },
    { keys: [ "website", "web", "landing", "tickets", "machol", "dance", "show"],
      a: "Machol Shalem: a site where buying a ticket is the obvious next thing to do. Look in the mug.",
      actions: [show("See the tickets", "desk_ticket_a"), theCase("p4")] },
    { keys: [ "film", "cinema", "video", "editor", "midman", "branding", "brand", "identity", "studio"],
      a: "MidmanArt, an identity and a site for a film editor. That is the camera on the left.",
      actions: [show("See the camera", "desk_camera")] },
    { keys: [ "mba", "digital mba", "business", "strategy", "research", "pride"],
      a: "The Digital MBA study. It hangs on the lanyard; a click turns it over.",
      actions: [show("See the badge", "desk_badge_card"), theCase("p6")] },
    { keys: [ "projects", "portfolio", "work", "cases", "craft"],
      a: "Seven, all within reach on this desk. His site shows them side by side.", actions: [SITE] },
    { keys: [ "favorite", "favourite", "best", "proudest", "fault"],
      a: ["He refuses to answer, so start where he would: the phone.", "The award winner keeps the trophies; the rest keep their pride."],
      actions: [PHONE] },
    { keys: [ "process", "approach", "method", "workflow", "drink"],
      a: "Understand, remove, refine. The login-flow case shows the method.", actions: [theCase("p2")] },
    { keys: [ "weakness", "weaknesses", "flaw", "page"],
      a: ["He kerns restaurant menus for fun. The rest you will have to ask him.", "One whole evening went into the reflection on a phone screen. He says it was worth it."] },
    { keys: [ "coffee", "tea", "mug", "switch"],
      a: ["No coffee in the mug. Only tickets.", "The cup is empty by choice. Try typing COFFEE on the keyboard."],
      actions: [show("See the mug", "desk_ticket_a")] },
    { keys: [ "site", "three", "threejs", "built", "made", "render", "this desk", "humor"],
      a: "Modelled and baked in Blender, drawn in the browser with three.js. Lamps, keys and blinds all answer a click." },
    { keys: [ "lamp", "light", "lights", "dark", "blinds", "answer"],
      a: "Click any lamp to switch it; the keyboard's knob dims them all; the blinds close too. Typing LIGHTS works as well." },
    { keys: [ "joke", "funny", "laugh", "render"],
      a: ["A designer broke up with the grid. It was too rigid.", "Two designers and one light bulb: one swaps it, the other asks whether it was on brand."] },
    { keys: [ "meaning of life", "42", "universe", "tune"],
      a: "Forty-two, and a contrast ratio of at least 4.5." },
    { keys: [ "3d", "blender", "cinema 4d", "c4d", "animation", "motion", "personal", "hobby", "side project", "greenery"],
      a: "In the evenings he builds little Blender scenes. They play on the iPad beside the camera.",
      actions: [show("See the iPad", "desk_ipad")] },
    { keys: [ "music", "listen", "song", "headphones", "microphone", "mic", "podcast", "tomcat"],
      a: "There is no playlist on this desk yet, so the headphones are only for show." },
    { keys: [ "plant", "plants", "flower", "cheers"],
      a: "Every plant on the desk is still green, which he counts as a second job." },
    { keys: [ "cat", "cats", "kitty", "tom", "pet", "purr", "farewell"],
      a: ["That is Tom, asleep on the chair. A click makes him purr.", "Tom holds the chair down. It is hard work."] },
    { keys: [ "thanks", "thank you", "thx", "cheers", "rude"],
      a: ["Glad to help. The lamp sends its regards.", "Any time. Say hello to the human."], actions: [WRITE] },
    { keys: [ "bye", "goodbye", "see you", "later", "ciao", "greetings"],
      a: "Off you go, then. Whoever comes next will find the lights on." },
    { keys: [ "stupid", "dumb", "useless", "hate", "mood"],
      a: "That stings, even for a script. Notes for the designer go to his inbox.", actions: [WRITE] },
  ],
  fallback: [
    "That is beyond my lines. He will know the answer.",
    "My script stops here; his inbox does not.",
    "A good question, and I am only a script. Write to him.",
    "Not in my script, I am afraid. Email works.",
  ],
  fallbackActions: [WRITE],
};
