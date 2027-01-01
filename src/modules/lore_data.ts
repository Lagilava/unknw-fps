// The story of UNKNW, "The Ferry Job". Every name here is original to this game.
// One rule: a wave is one weekly show, and the game is one year of them. Time is the same inside and out, but the player
// is frozen from the end of one show to the start of the next, so they do not age.
// Players open these pages in any order and may have skipped every scene, so each one has to make sense
// by itself: `about` says in plain words who, when and why, then comes the document. Whole sentences, no
// riddles. Nothing here says that you can stop. What hides under the story is in CLAUDE.md.
// SPOILERS: Juno dies in week 33. Nothing open before wave 44 may say so, and nothing before 52 may say how. That goes
// for the wall notes (BEATS) and the headings of locked parts too: anybody can read those on the first day.
// `wave` is the wave that has to be cleared to recover an entry; 0 is open from the start.
import { LINE, quoteOf, textOf, type LineId } from "./juno";

/** The whole premise, first thing on the Story page. */
export const PREMISE = [
  "You're twenty-one. Your sister Juno is seventeen. It's just the two of you at number 12, and you owe eight months' rent.",
  "You told Juno you'd found work on the ferries.",
  "Really, you signed up for a TV show. You fight one wave of machines a week, live, for fifty-two weeks. Last the whole year and the show pays everything you owe. Go down before that, and your family gets nothing.",
  "Between shows they freeze you. You can hear, but you can't move or speak, and you don't age. Juno comes to see you on Wednesdays, when she can.",
];

export interface Chapter {
  id: string;
  wave: number;
  part: string;
  title: string;
  art: string;
  /** One line for the shelf: what this one is about. */
  hook: string;
  /** Who is speaking or writing, when, and why. */
  about: string;
  text: string[];
  quote: { who: string; line: string };
}

export const CHAPTERS: Chapter[] = [
  {
    id: "draw", wave: 0, part: "1. The lie", title: "The Ferry Job", art: "draw",
    hook: "The message you never sent.",
    about: "You recorded this for Juno on the number 40 bus, on your way to the TV studio. It cuts off when the bus pulls in.",
    text: [
      "Hey. It's me. So, I got a job. On the ferries. I start tonight. I'm going to be away for a while. A year.",
      "They pay at the end. It'll cover the rent, all eight months. Mrs. Adeyemi's going to say it's nine. Don't argue with her. There's money in the biscuit tin. Go to school, okay?",
      "And sorry about Sunday. I didn't mean it. You can sing in the house. I like it. You never got to the end of that song. How does it",
    ],
    quote: { who: "Your form for the show, under “Why do you want to take part?”", line: "To pay the rent." },
  },
  {
    id: "grid", wave: 0, part: "1. The lie", title: "Live from Meridian", art: "grid",
    hook: "The host's cards, with some lines crossed out.",
    about: "Lucan Vey presents the show. These are the cards he read from on your first night. Somebody crossed out the parts he wasn't to say.",
    text: [
      "CARD 1. Good evening. We're live from Meridian, and we have a new player. Twenty-one, from Block 9. Eight months behind with the rent, and a little sister at home.",
      "CARD 2. One wave a week, for fifty-two weeks. If they last the year, we pay everything they owe. ~~Nobody has ever lasted the whole year.~~",
      "CARD 3. Between shows we freeze them, so they don't move and they don't get any older. ~~They can still hear.~~",
      "In pencil, at the bottom: Let the sister visit. People like the sister.",
    ],
    quote: { who: "Lucan Vey, when he thought his microphone was off", line: "Is it the same one next week? Do I have to learn the name?" },
  },
  {
    id: "rent", wave: 1, part: "1. The lie", title: "Number 12", art: "relay",
    hook: "Your landlady's rent book.",
    about: "Mrs. Adeyemi lives downstairs and owns the building. She wrote this in her rent book the week you left.",
    text: [
      "No. 12. Nine months owing. They say it's eight. I have counted it twice.",
      "Went into the chip shop on Friday and there was my tenant on the TV, holding a gun. Juno was at the counter. She wasn't crying. She wasn't doing anything. I took her home.",
      "The show pays at the end of the year or not at all. So that is a girl of seventeen, on her own up there, until next winter.",
    ],
    quote: { who: "Underneath, in the same pen", line: "Take her up some dinner." },
  },
  {
    id: "homework", wave: 4, part: "2. Wednesdays", title: "Somebody I Admire", art: "shadow",
    hook: "Juno's English homework.",
    about: "Everybody at Juno's school watches the show. She was asked to write a page about a person she admires.",
    text: [
      "Everybody else is writing about the person on the show. I'm not doing that.",
      "I'm writing about the person who learned to plait hair out of a library book, because I was six and I had a school photo. It took four hours. It looked terrible. I've still got the photo.",
      "They walked me to school every day until I was twelve, even after night shifts.",
      "It is the same person. I didn't want to say that in class.",
    ],
    quote: { who: "Her teacher, in green pen", line: "Lovely work, Juno. Please come and see me if you need more time." },
  },
  {
    id: "library", wave: 7, part: "2. Wednesdays", title: "The New Girl", art: "library",
    hook: "Notes from the library's front desk.",
    about: "Juno started work at the library after school, to pay the rent while you're away. The staff leave each other notes.",
    text: [
      "Monday. New girl started, Juno. Seventeen. Very polite. Told Mr. Osei to be quiet and he WAS quiet.",
      "Tuesday. She sings when she's putting the books back. Always the same song, and she always stops before the end.",
      "Friday. She asked if there were any more hours going. I said wasn't she at school? She said yes, and were there any more hours going?",
    ],
    quote: { who: "Juno, on the form for her badge", line: "Can it just say Juno?" },
  },
  {
    id: "depot", wave: 11, part: "2. Wednesdays", title: "Asleep on the 40", art: "bus",
    hook: "The bus driver's log.",
    about: "Juno works the late shift now and gets the last bus home. The driver of the number 40 keeps a log of every night.",
    text: [
      "22:12. Library stop. Same girl as always, red coat. Asleep before I'd shut the doors.",
      "22:58. Depot. Found her still on board, upstairs, face down in a history book. She'd missed her stop by six miles. Drove her back. Not supposed to.",
      "22:41. Next night. Stopped at Block 9 and went up and woke her. She said, “Thanks, Dad,” and then she went bright red.",
    ],
    quote: { who: "Added on the inside cover", line: "Girl in the red coat: Block 9. WAKE HER UP." },
  },
  {
    id: "school", wave: 16, part: "3. The late shift", title: "To the Parent or Guardian", art: "clocks",
    hook: "A letter from Juno's school.",
    about: "The school posted this to number 12. It is addressed to you, but you are frozen in a studio across the city, so Juno opened it.",
    text: [
      "I am writing because Juno has missed six Fridays. When she is here, she is often asleep.",
      "She is one of the brightest students I have taught. I would hate for her to fall behind in her last year.",
      "I understand that things are difficult at home. Could you please telephone me? Any evening will do.",
    ],
    quote: { who: "Juno's reply, in your handwriting, nearly", line: "Juno has been poorly. She will catch up. She always catches up." },
  },
  {
    id: "sunday", wave: 21, part: "3. The late shift", title: "That Sunday", art: "choir",
    hook: "A page from Juno's notebook.",
    about: "Four days before you left, Juno came in singing while you were adding up the bills, and you snapped at her. She has been thinking about it since.",
    text: [
      "I made that song up when I was little. You used to work late, and I'd sing it at the window until I saw you come round the corner. It's about somebody rowing a boat in the dark who can't stop.",
      "I got as far as “wind and rain and foam”, and you said, “I can't do this with you here.”",
      "I was so angry. I was still angry when I saw you on that screen. I think I took the job partly to show you I could help.",
      "Tonight I added up the bills three times and got three different answers. Somebody went past the window singing. And I opened my mouth to shout at them, and it was your voice that was going to come out.",
    ],
    quote: { who: "At the bottom of the page", line: "Tell them on Wednesday." },
  },
  {
    id: "eighteen", wave: 26, part: "3. The late shift", title: "One Extra Candle", art: "returned",
    hook: "What Mrs. Adeyemi said at Juno's birthday.",
    about: "Juno turned eighteen halfway through your year. Mrs. Adeyemi made the cake and gave a speech, though there were only two people there.",
    text: [
      "Sit down, Juno. No, leave the plates. Sit down.",
      "I've put nineteen candles on. Eighteen are yours. The other one is for the empty chair.",
      "When you came to my door with that first envelope I said I didn't want it, and you said, “It's what we owe.” You sounded just like them.",
      "I'm going to say this once. The rent can wait. You are allowed to be late with the rent. Now blow them out, before we lose the building.",
    ],
    quote: { who: "Juno, with her mouth full", line: "I'm not going to be late with the rent." },
  },
  {
    id: "calendar", wave: 31, part: "3. The late shift", title: "When You Get Home", art: "calendar",
    hook: "The list on Juno's calendar.",
    about: "Juno crosses off each week on a calendar in the kitchen. This is what she has written in the last square, the day you get out.",
    text: [
      "Meet them at the studio. Red coat, so they can see me.",
      "Get the number 40 home. Let them have the window.",
      "Don't shout until they've eaten.",
      "Sing them the last line. (It's good. I've practised it.)",
      "Then sleep for a week. Both of us. Nobody is allowed to knock.",
    ],
    quote: { who: "Next to it, very small", line: "21 to go." },
  },
  {
    id: "orders", wave: 40, part: "4. The last weeks", title: "Block 9: Do Not Discuss", art: "echo",
    hook: "Two people in the control room.",
    about: "Dana and Remi run the freezing room at the studio. This is their chat from the week Lucan Vey came down to the window himself.",
    text: [
      "REMI: why is VEY doing the visit",
      "DANA: orders",
      "REMI: he said she's got exams",
      "DANA: i know what he said",
      "REMI: dana they can HEAR in there",
      "DANA: i know they can hear. i'm the one who does the ears",
      "REMI: so somebody should tell them",
      "DANA: it's in the contract. nobody tells them anything until week 52. twelve weeks",
      "REMI: every wednesday at two they look at that door",
      "DANA: they can't move their eyes",
      "REMI: i know. i'm telling you they look at the door",
    ],
    quote: { who: "Dana, four minutes later", line: "there's a landlady who keeps ringing up. i might lose the form that says no." },
  },
  {
    id: "goodbye", wave: 44, part: "4. The last weeks", title: "What I Said for You", art: "architect",
    hook: "Mrs. Adeyemi spoke when you couldn't.",
    about: "Juno died in week thirty-three of the show. She was eighteen. The studio did not tell you. Mrs. Adeyemi gave this speech at the funeral, and kept a copy for you.",
    text: [
      "There is somebody who should be standing here instead of me. They don't know. I want that written down somewhere, that they don't know.",
      "Juno was the loudest person who ever lived in my building. I used to bang on the ceiling with a broom. I would give a great deal to have to get that broom out.",
      "She told me she couldn't rest until they were home. I said, “Juno, you can rest now and again.” She said, “In twenty-one weeks.”",
      "The library shut for the day. The driver of the number 40 stood at the back. He couldn't come any further in than that.",
    ],
    quote: { who: "On the card with the flowers", line: "From number 12. Both of you." },
  },
  {
    id: "home", wave: 52, part: "4. The last weeks", title: "The Last Line", art: "door",
    hook: "The last message on your phone.",
    about: "Juno used to ring your phone in the weeks when she couldn't visit, and leave you a message. She left this one in week 33, from the bus stop. She was so tired that she stepped off the kerb without looking, and the bus hit her. You heard it when you got home.",
    text: [
      "It's me. I've just locked up, and I'm at the bus stop.",
      "I gave Mrs. Adeyemi the last envelope this morning. It's paid. All of it. I've been walking round all day wanting to tell you.",
      "I know I said I'd wait until you got home to sing you the end of it. But when you hear this, you'll be at home. So it counts.",
      "Oh, who's that rowing in the dark? It's cold black water, wind and rain and foam. Let go the oars, you're home.",
      "That's my bus. I'll see you",
    ],
    quote: { who: "In the same message", line: "It was nine months, by the way. You said eight." },
  },
];

/** Where each visit falls in the story, for somebody who skipped it. */
const VISITS: Partial<Record<LineId, string>> = {
  juno_1: "Juno has heard the message you never sent.",
  juno_2: "She has put your shoes by the door.",
  juno_4: "She missed a week, so she rang your phone instead. The rent is due.",
  juno_7: "She has some news.",
  juno_11: "She missed three weeks. She has been working late.",
  juno_16: "She has stopped going to school on Fridays.",
  juno_21: "She understands something about that Sunday.",
  juno_26: "She is eighteen, and you are halfway.",
  juno_31: "She can't stay long today.",
  nobody_36: "Visiting day. Nobody came.",
  vey_40: "The host of the show comes instead.",
  adeyemi_44: "Your landlady tells you what the show won't.",
};

/** What was said at each visit, in order: seen in play and kept in the archive. */
export const MEMORIES: { wave: number; who: string; line: string; short: string; about: string }[] = (Object.keys(LINE) as LineId[])
  .filter(id => LINE[id].wave)
  .map(id => {
    const { wave, who } = LINE[id];
    return { wave: wave!, who, line: textOf(id), short: quoteOf(id), about: VISITS[id] || "" };
  });

export interface Person {
  id: string; wave: number; name: string; role: string; bio: string; line: string;
}

export const PEOPLE: Person[] = [
  { id: "operator", wave: 0, name: "You", role: "The player from Block 9",
    bio: "You are twenty-one, and you have looked after Juno since she was small. You fell eight months behind with the rent, by your count. So you told your sister you had a job on the ferries, and you got on a bus to the studio.",
    line: "So, I got a job. On the ferries." },
  { id: "juno", wave: 0, name: "Juno", role: "Your little sister",
    bio: "Juno is seventeen. She sings all the time, and you always knew which room she was in. She is on her own at number 12 now, and she comes to see you on Wednesdays when she can.",
    line: "I'm still angry with you. I'm not going to pretend I'm not." },
  { id: "vey", wave: 0, name: "Lucan Vey", role: "Host of the show",
    bio: "Lucan is always polite, and he always remembers your name on camera. He has been doing the show for years, and he has never had to pay anybody at the end of it.",
    line: "If they don't, the family gets nothing." },
  { id: "adeyemi", wave: 1, name: "Mrs. Adeyemi", role: "Your landlady",
    bio: "She lives downstairs. She says you owe nine months, not eight. She also leaves a plate of dinner outside your sister's door most nights, and says it's leftovers.",
    line: "Take her up some dinner." },
  { id: "warden", wave: 10, name: "Warden", role: "One of the show's star machines",
    bio: "Watch the ground under your feet. The Warden's mark follows you. Move the moment it stops, and if the Warden flies up, run.", line: "" },
  { id: "seraph", wave: 10, name: "Seraph", role: "One of the show's star machines",
    bio: "When the Seraph disappears, look behind you. It lets you see it once, then it strikes from your back.", line: "" },
  { id: "cherub", wave: 10, name: "Cherub", role: "One of the show's star machines",
    bio: "The Cherub closes in the safe area around you. Its pulse can briefly disable sprinting and reloading.", line: "" },
];

/** The year, counted from the night you left. */
export const TIMELINE: { wave: number; when: string; what: string }[] = [
  { wave: 0, when: "The night you left", what: "You tell Juno you've got a job on the ferries, and take the number 40 to the TV studio." },
  { wave: 1, when: "Week 1", what: "Juno sees you on the screen in the chip shop. She comes to the first visiting day." },
  { wave: 4, when: "Week 4", what: "Juno starts paying Mrs. Adeyemi a little of the rent each week. She won't say how." },
  { wave: 7, when: "Week 7", what: "Juno gets a job at the library, after school." },
  { wave: 11, when: "Week 11", what: "Juno is on the late shift, and gets the last number 40 home. You turn twenty-two." },
  { wave: 16, when: "Week 16", what: "Juno stops going to school on Fridays, so that she can work." },
  { wave: 21, when: "Week 21", what: "Juno forgives you for that Sunday." },
  { wave: 26, when: "Week 26", what: "Juno turns eighteen. You are halfway." },
  { wave: 31, when: "Week 31", what: "Juno visits you. She is very tired." },
  { wave: 44, when: "Week 44", what: "Mrs. Adeyemi tells you that Juno died in week 33, on her way home from work. The studio had kept it from you." },
  { wave: 52, when: "Week 52", what: "The show pays the rent, but Juno had paid it already, in week 33. You go home, and listen to the messages she left on your phone." },
];

/** Things in the arena that can be read where they are (story_beats.ts puts them there). A player may find one having
 *  skipped every scene, so `about` says in plain words what it is, who made it and why it matters, and `words` is only
 *  what is written on it, never mixed (with a label where a second hand has added something). `wave`: it turns up once that wave is cleared, so nothing is there before it
 *  could be. `at` is world x, y, z; `ry` turns the face toward the reader. */
export interface Beat {
  id: string; wave: number; place: string; title: string; look: "paper" | "chalk" | "screen" | "door" | "plate";
  at: [number, number, number]; ry: number; face: string[]; about: string; words: Array<string | [label: string, text: string]>;
}

const QUARTER = Math.PI / 2;
export const BEATS: Beat[] = [
  { id: "drawing", wave: 0, place: "The yard, facing where you wake", title: "Juno's drawing", look: "paper",
    at: [-2.9, 1.35, 4], ry: 0, face: ["crane"],
    about: "Your little sister Juno drew this for you when she was six. You always kept it in your wallet. The show found it and put it up here.",
    words: ["This is me and you at your work. You are the one with the crown."] },
  { id: "tally", wave: 0, place: "South-west block", title: "Scratches on the wall", look: "chalk",
    at: [-13, 1.4, 60], ry: Math.PI, face: ["|||| |||| ||||", "|||| |||| ||||", "|||| |||| |||| |"],
    about: "Another player was here before you. They made one scratch for every week they lasted. There are thirty-seven. You have to last fifty-two.",
    words: [] },
  { id: "method", wave: 2, place: "South-east block", title: "The rules for studio staff", look: "paper",
    at: [16, 1.45, 60], ry: Math.PI, face: ["STAFF RULES", "1. WEDNESDAYS ONLY", "2. KEEP IT CHEERFUL", "3. CUT THE SOUND"],
    about: "This is for the people who work on the show. You weren't meant to see it.",
    words: ["1. Families may only visit on Wednesdays.", "2. Visits must be cheerful.", "3. If a visitor tells a player how to leave the show, switch the sound off.",
      ["Added in pen", "Keep an eye on Juno, from number 12. She is very careful how she starts."]] },
  { id: "cores", wave: 0, place: "Lift core A", title: "The visiting hours", look: "plate",
    at: [-31.4, 1.5, 0], ry: 0, face: ["VISITING HOURS", "WEDNESDAY, 2 to 4", "Please do not shout"],
    about: "Between shows you are frozen. On Wednesdays your family can come and talk to you through a window.",
    words: ["Visiting hours: Wednesday, 2 to 4. Please do not shout at the players.", ["Scratched underneath", "They can hear you. Talk to them."]] },
  { id: "kettle", wave: 1, place: "Lift core B", title: "Juno's list", look: "paper",
    at: [31.4, 1.45, 0], ry: 0, face: ["WEDNESDAY", "tell them about school", "careful how I start", "don't cry"],
    about: "Juno wrote down what to say before she visited you. She left the list behind.",
    words: ["Tell them about school.", "Be careful how I start.", "Don't say I'm worried about the rent.", "Don't cry."] },
  { id: "clocks", wave: 0, place: "North wall", title: "The writing on the wall", look: "chalk",
    at: [-8, 1.7, -37.97], ry: 0, face: ["1 WAVE = 1 WEEK", "FROZEN IN BETWEEN"],
    about: "Another player wrote this on the wall, to help whoever came next.",
    words: ["One wave is one week. They freeze you in between, so you don't feel the time go by. Your family does."] },
  { id: "roster", wave: 0, place: "West wall", title: "Your deal with the show", look: "paper",
    at: [-64, 1.5, 60], ry: QUARTER, face: ["NUMBER 12", "rent, 8 months", "PAID AT WEEK 52", "not before"],
    about: "You owe eight months' rent on the flat you share with Juno. This is what you signed so that the show would pay it.",
    words: ["If the player lasts all fifty-two weeks, we pay the rent. If they don't, we pay nothing."] },
  { id: "gate", wave: 1, place: "By the exits", title: "The visitors' book", look: "paper",
    at: [20, 1.45, 116], ry: Math.PI, face: ["VISITORS", "Name: Juno", "From: number 12", "Reason: to shout"],
    about: "Everybody who visits a player has to sign this book. Juno filled it in the first time she came to see you.",
    words: ["Name: Juno.", "From: Number 12, Block 9.", "Reason for visit: To shout at somebody."] },
  { id: "screen", wave: 1, place: "West End Market", title: "The TV in the chip shop", look: "screen",
    at: [-43.55, 2, 142], ry: QUARTER, face: ["LIVE TONIGHT", "BLOCK 9 HOLDS!", "WEEK 1 OF 52"],
    about: "You told nobody you were going on the show. Juno found out in a chip shop like this one. She looked up at the TV, and it was you, with a gun.",
    words: [] },
  { id: "pharmacy", wave: 7, place: "East Pharmacy", title: "The library's job advert", look: "paper",
    at: [43.55, 1.5, 142], ry: -QUARTER, face: ["HELP WANTED", "City Library", "after school", "I GOT IT!"],
    about: "Juno works at the library now, to pay the rent while you're away. She asked the studio to put this up where you would see it.",
    words: ["Help wanted at the City Library. After school and evenings.", ["In Juno's writing", "I got it!"]] },
  { id: "poster", wave: 1, place: "Civic Records", title: "The lost property slip", look: "paper",
    at: [-43.45, 1.5, 170], ry: QUARTER, face: ["FOUND", "ON NUMBER 40", "ONE PHONE"],
    about: "On your way here you recorded a message for Juno, and then you left your phone on the bus. The bus company gave it to her, so she has heard it.",
    words: ["Found on the number 40: one phone. Collected by Juno, number 12."] },
  { id: "door", wave: 0, place: "Union Street", title: "Your front door", look: "door",
    at: [43.45, 0, 172], ry: -QUARTER, face: ["12"],
    about: "This is a copy of the door to your flat. The show made it for the cameras, and there is nothing behind it. Stand still and listen, though.",
    words: [] },
  // Out of reach of the perk machine in the statue (5.2 m), which would take the E key.
  { id: "statue", wave: 0, place: "The square", title: "The plate on Vey's statue", look: "plate",
    at: [-4.4, 0.95, 169.6], ry: Math.PI, face: ["LUCAN VEY", "Bringing families", "together"],
    about: "Lucan Vey is the host of the show. He paid for this statue of himself.",
    words: ["Lucan Vey. Bringing families together."] },
  { id: "barrier", wave: 4, place: "District Closed", title: "Juno's message", look: "chalk",
    at: [-12, 0.46, 228.84], ry: Math.PI, face: ["HAVE YOU", "EATEN?"],
    about: "When you came home late, Juno always asked you this. You always said yes, even when you hadn't. She asked the studio to write it here for you.",
    words: ["Have you eaten?"] },
];
