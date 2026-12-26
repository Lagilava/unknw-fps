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
      "Juno, it's me. You're probably asleep. I got a job. It's on the ferries. It's nights, and I have to live on the boat, so I won't be home for a while. It's a year. I know. I can't even sit on the number 40 without feeling sick. I'll get used to it.",
      "They pay me at the end, all at once. It covers everything we owe Mrs. Adeyemi. It's eight months. She'll tell you it's nine. There's some money in the biscuit tin. Don't miss school.",
      "About Sunday. You came in singing, and I said you were a weight round my neck. I shouldn't have said it. It isn't true. You haven't sung since. You never even finished the song, and I",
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
      "I got as far as “wind and rain and foam”, and you said I was a weight round your neck.",
      "I was so angry. I was still angry when I saw you on that screen. I think I took the job partly to show you I wasn't a weight.",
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
    hook: "The note in Juno's coat.",
    about: "Juno was hit by a bus after a late shift. She was so tired that she stepped off the kerb without looking. This was in her pocket. Mrs. Adeyemi gave it to you when you came home.",
    text: [
      "FOR WHEN THEY GET BACK. DO NOT LOSE THIS, JUNO.",
      "Oh, who's that rowing in the dark? It's cold black water, wind and rain and foam.",
      "And then you go quiet for a second, so they think you've forgotten it.",
      "Let go the oars, you're home.",
    ],
    quote: { who: "On the back", line: "P.S. It was nine months. I checked." },
  },
];

/** Where each visit falls in the story, for somebody who skipped it. */
const VISITS: Partial<Record<LineId, string>> = {
  juno_1: "Juno has heard the message you never sent.",
  juno_2: "She has put your shoes by the door.",
  juno_4: "She missed a week. The rent is due.",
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
    line: "I got a job. It's on the ferries." },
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
    bio: "Watch the ground under your feet. The Warden burns the spot it marks, so move as soon as the mark appears.", line: "" },
  { id: "seraph", wave: 10, name: "Seraph", role: "One of the show's star machines",
    bio: "When the Seraph disappears, check your flanks. It strikes from beside you.", line: "" },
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
  { wave: 52, when: "Week 52", what: "The show pays the rent. You find out how Juno died, and you go home." },
];

/** Things lying about in Grid 07 that can be read where they are (story_beats.ts puts them there).
 *  `at` is world x, y, z; `ry` turns the face toward the reader. */
export interface Beat {
  id: string; place: string; title: string; look: "paper" | "chalk" | "screen" | "door" | "plate";
  at: [number, number, number]; ry: number; face: string[]; text: string[];
}

const QUARTER = Math.PI / 2;
export const BEATS: Beat[] = [
  { id: "drawing", place: "The yard, facing where you wake", title: "A drawing for Juno", look: "paper",
    at: [-2.9, 1.35, 4], ry: 0, face: ["crane"],
    text: [
      "Two people under a crane, in crayon. The taller one is wearing a crown.",
      "On the back: “This is us at your work. You are the one with the crown. Love from Juno, age 6.” You kept it in your wallet. The show has pinned it up here.",
    ] },
  { id: "tally", place: "South-west block", title: "Somebody was counting waves", look: "chalk",
    at: [-13, 1.4, 60], ry: Math.PI, face: ["|||| |||| ||||", "|||| |||| ||||", "|||| ||"],
    text: [
      "A player before you kept count here, one scratch for every week.",
      "There are thirty-seven. A whole year is fifty-two.",
    ] },
  { id: "method", place: "South-east block", title: "The show's rules for staff", look: "paper",
    at: [16, 1.45, 60], ry: Math.PI, face: ["SHOW NOTES", "1. KEEP THEM IN", "2. KEEP IT CHEERFUL", "3. CUT THE SOUND"],
    text: [
      "For all staff. Families may visit on Wednesdays. Keep it cheerful. If a visitor says anything about how to leave the show, switch the sound off at once.",
      "In the margin: “Block 9's sister picks her words very carefully.” Somebody else has written: “Good. Leave her sound on.”",
    ] },
  { id: "cores", place: "Lift core A", title: "Visiting hours", look: "plate",
    at: [-31.4, 1.5, 0], ry: 0, face: ["VISITING HOURS", "WEDNESDAY, 2 to 4", "Please do not shout"],
    text: [
      "Wednesdays, 2 to 4. Please do not shout at the players.",
      "Scratched into the plate underneath: “They're frozen, not deaf. Talk to them.”",
    ] },
  { id: "kettle", place: "Lift core B", title: "Juno's notes for visiting you", look: "paper",
    at: [31.4, 1.45, 0], ry: 0, face: ["WEDNESDAYS", "tell them the gossip", "think about how I start", "don't cry"],
    text: [
      "Juno dropped this on her first visit. “Tell them the gossip. Think about how I start. Don't cry on the glass, it leaves marks.”",
      "At the bottom: “Don't let them see I'm worried about the rent.”",
    ] },
  { id: "clocks", place: "North wall", title: "One show a week", look: "chalk",
    at: [-8, 1.7, -37.97], ry: 0, face: ["1 WAVE = 1 WEEK", "FROZEN IN BETWEEN"],
    text: [
      "In chalk: “One wave is one week. They freeze us in between, so it feels like one long day.”",
      "Under it, somebody has written the names of the children they were missing.",
    ] },
  { id: "roster", place: "West wall", title: "What the show will pay for", look: "paper",
    at: [-64, 1.5, 60], ry: QUARTER, face: ["NUMBER 12", "rent, 8 months", "PAID AT WEEK 52", "not before"],
    text: [
      "Number 12, Block 9. Rent, eight months. To be paid at the end of week fifty-two, and not before.",
      "A note for staff: “We have never had to pay one of these. Do not worry about the budget.”",
    ] },
  { id: "gate", place: "By the exits", title: "The visitors' book", look: "paper",
    at: [20, 1.45, 116], ry: Math.PI, face: ["VISITORS", "Juno, number 12", "Juno, number 12", "who is she here for?"],
    text: [
      "“Juno, number 12.” She has signed in as early as they'll let her, with a drawing of a boat next to her name.",
      "Under “Reason for visit” she has written, “To shout at somebody.”",
    ] },
  { id: "screen", place: "West End Market", title: "The chip shop screen", look: "screen",
    at: [-43.55, 2, 142], ry: QUARTER, face: ["LIVE TONIGHT", "BLOCK 9 HOLDS!", "WEEK 1 OF 52"],
    text: [
      "Juno was in a chip shop just like this one when she looked up and saw you on the screen, holding a gun.",
      "They've built a copy of it for the show. The chips are plastic.",
    ] },
  { id: "pharmacy", place: "East Pharmacy", title: "Help wanted at the library", look: "paper",
    at: [43.55, 1.5, 142], ry: -QUARTER, face: ["HELP WANTED", "City Library", "after school", "ask for hours"],
    text: [
      "“Help wanted at the City Library. After school and evenings. Ask at the desk about extra hours.”",
      "One of the paper strips with the phone number on it has been torn off.",
    ] },
  { id: "poster", place: "Civic Records", title: "Your phone, handed in", look: "paper",
    at: [-43.45, 1.5, 170], ry: QUARTER, face: ["FOUND", "ON NUMBER 40", "ONE PHONE"],
    text: [
      "Lost property, number 40 bus. One phone. Collected by Juno, number 12.",
      "Your message was still on it. You never pressed send. She waited until she got home to play it.",
    ] },
  { id: "door", place: "Union Street", title: "Your front door", look: "door",
    at: [43.45, 0, 172], ry: -QUARTER, face: ["12"],
    text: [
      "The door to number 12 stands on its own. There's no house behind it. The show built it from a photograph.",
      "They got the brown exactly right. If you stand close, you can sometimes hear somebody singing on the other side.",
    ] },
  { id: "statue", place: "The square", title: "A statue of Lucan Vey", look: "plate",
    at: [0, 0.95, 172.4], ry: Math.PI, face: ["LUCAN VEY", "Bringing families", "together"],
    text: [
      "Lucan Vey paid for his own statue. The plate says “Bringing families together”.",
      "Somebody has left a bill on it for eight months' rent.",
    ] },
  { id: "barrier", place: "District Closed", title: "A message from Juno", look: "chalk",
    at: [-12, 0.46, 228.84], ry: Math.PI, face: ["HAVE YOU", "EATEN?"],
    text: [
      "“Have you eaten?” You used to come in late and say yes. Juno always asked anyway.",
      "She's chalked it here, where the cameras can see it.",
    ] },
];
