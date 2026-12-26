// The story of UNKNW, "The Ferry Job". Every name here is original to this game.
// One rule: every wave you survive, three years pass outside, and your sister gets older.
// Players open these pages in any order and may have skipped every scene, so each one has to make sense
// by itself: `about` says in plain words who, when and why, then comes the document. Whole sentences, no
// riddles. Only Juno's list, after wave 22, says that you can stop. What hides under the story is in CLAUDE.md.
// `wave` is the wave that has to be cleared to recover an entry; 0 is open from the start.
import { LINE, junoAge, quoteOf, textOf, type LineId } from "./juno";

/** The whole premise, first thing on the Story page. */
export const PREMISE = [
  "You're twenty-one. Your sister Juno is seventeen. It's just the two of you at number 12, and unless you can find eight months' rent, you're out.",
  "You told Juno you'd found work on the ferries.",
  "Instead, you signed up for a TV show. In an arena called the Grid, you fight wave after wave of machines. Each wave you survive earns your family another payment.",
  "They never told you how time works in the Grid. For every wave you survive, three years pass outside. Juno grows older. You stay twenty-one.",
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
    hook: "An unsent message for Juno.",
    about: "On the number 40 to Meridian Television Studios. The recording cuts off as the bus pulls in.",
    text: [
      "Juno, it's me. Listen, I got that job on the ferries. It's all night crossings, so I'll be away for a while. Don't laugh. I know I get sick on the number 40 bus.",
      "The first money comes on Friday. Take it straight to Mrs. Adeyemi for the rent, before she puts us out. We owe her eight months. She'll say it's nine. It's eight.",
      "And, Juno, about Sunday. You came in singing, and I'd just been adding up what we owe, and I said you were a weight round my neck. You're not a weight. You stopped singing. You didn't even finish the song, and I",
    ],
    quote: { who: "Show application, reason for volunteering", line: "To pay the rent." },
  },
  {
    id: "grid", wave: 0, part: "1. The lie", title: "Live from Meridian", art: "grid",
    hook: "Lucan Vey's cue cards, with cuts in pencil.",
    about: "Opening night. Lucan Vey has a few changes to make before he goes on air.",
    text: [
      "CARD 1. Good evening, Meridian! If you've ever lain awake wondering how you're going to pay the rent, keep an eye on tonight's player from Block 9.",
      "CARD 2. Every wave they survive in the Grid puts money in the family account. First we clear the debts. After that, whatever the family needs, we cover. ~~Payments cease the moment the player falls.~~",
      "CARD 3. Now, take a good look at that face. In three years, when that first wave is over, our player will still be twenty-one. ~~Imagine their surprise when they find out.~~",
      "Production note in the margin — Approve all family visits. Get the reaction shot.",
    ],
    quote: { who: "Lucan Vey, on an open mic", line: "Don't tell me how old the sister is now. I don't want to know." },
  },
  {
    id: "relay", wave: 1, part: "1. The lie", title: "Number 12", art: "relay",
    hook: "A payment Mrs. Adeyemi can't account for.",
    about: "Your landlady's rent book, the week you left. The last entry runs into the margin.",
    text: [
      "No. 12 — Nine months outstanding. Tenant disputes the ninth. Checked both columns again.",
      "Paid in full last night. Bank gives a ferry company as the sender. I'd like to know what job on a ferry pays nine months' rent in a night.",
      "Saw my tenant on the chip shop television, gun in hand. Juno was there, fork halfway to her mouth. I sat down with her.",
    ],
    quote: { who: "Mrs. Adeyemi, below the balance", line: "Who's looking in on Juno?" },
  },
  {
    id: "older", wave: 3, part: "2. Juno grows up", title: "Two Lunches", art: "clocks",
    hook: "A Wednesday in the control room.",
    about: "Nine years after you left. Dana and Remi are on duty while Juno waits for her visit.",
    text: [
      "DANA: can you check the age on the visitor form for block 9?",
      "REMI: 26. why?",
      "DANA: i remember signing her in at 17",
      "REMI: well we've been here nine years",
      "DANA: yeah. look at the monitor though. still 21",
      "REMI: oh",
      "DANA: she's brought lunch for both of them again",
      "REMI: did nobody tell her she can't pass anything through the glass?",
      "DANA: i did. years ago",
    ],
    quote: { who: "Juno, correcting “little sister” in the visitors' book", line: "Big sister." },
  },
  {
    id: "chair", wave: 5, part: "2. Juno grows up", title: "The Empty Chair", art: "returned",
    hook: "A wedding guest asks if the seat is taken.",
    about: "Fifteen years after you left. At Juno and Femi's wedding, Mrs. Adeyemi is sitting in the front row.",
    text: [
      "No, you can sit here by me. It's the one on the other side I'm keeping.",
      "I said to Juno this morning, “An empty chair up front, love? Bit morbid. People will think there's been a death.” She looked at me in that dress and said, “They're not dead, they're on Channel Four.”",
      "Well, nobody would sit next to it, so I did. By the time they brought the food out I'd told that chair every bit of gossip on our street.",
      "“You should see how beautiful she looks.” I kept saying that to the chair.",
    ],
    quote: { who: "Femi, the groom", line: "Do you think I ought to go over and say hello?" },
  },
  {
    id: "telly", wave: 7, part: "2. Juno grows up", title: "A Person in My Family", art: "shadow",
    hook: "Your niece's first school essay about you.",
    about: "Juno brought her daughter to the studio when she was three. Two years later, aged five, she wrote this for school.",
    text: [
      "My mum was little once and the person in the telly used to look after her.",
      "Mum is old now and they are still young. I asked how and she said it was complicated. She helped me spell that.",
      "We went to see them and Mum said say hello and I didn't. I did wave a little bit. I don't know if it was a big enough wave.",
    ],
    quote: { who: "Her teacher, in green pen", line: "What a great imagination!" },
  },
  {
    id: "song", wave: 9, part: "3. Juno gets older", title: "The Last Line", art: "choir",
    hook: "Juno remembers the Sunday before you left.",
    about: "From Juno's diary, twenty-seven years after you took the bus to the studio.",
    text: [
      "I can still see you at the table, adding up the bills. I came in singing and you said I was a weight round your neck. I'd got all the way to the last line.",
      "I made that song up when I was little. You used to work late and I'd sing it while I waited for you.",
      "Oh, who's that rowing in the dark, with one more crossing, one more mark? It's cold black water, wind and rain and foam.",
      "That's as far as I get. I know it's silly, but if I finish it and you're still not here, what do I sing while I wait?",
      "I'm forty-four. I've been angry with you longer than we lived together. On Wednesday I'm going to sing the whole thing.",
    ],
    quote: { who: "Added on Wednesday, in the same hand", line: "Let go the oars, you're home." },
  },
  {
    id: "adeyemi", wave: 11, part: "3. Juno gets older", title: "Nine Months", art: "architect",
    hook: "Juno speaks at Mrs. Adeyemi's funeral.",
    about: "Thirty-three years after you left. Juno is fifty.",
    text: [
      "When Mrs. Adeyemi knocked the day after the rent was paid, I shouted through the door, “You've had your money!” She said, “I know, Juno. Open the door. This is hot.”",
      "She'd brought my dinner. I was seventeen and living on my own, and the next evening I found myself listening for her knock.",
      "She told me I couldn't cook. When I told her I was getting married she said, “Juno, he's a bit boring.” Sorry, Femi. I did marry you.",
      "There's one thing she'd want me to settle while I've got you all here. We paid her every penny we owed. And I've seen the rent book now. It was nine months.",
    ],
    quote: { who: "From Mrs. Adeyemi's will", line: "To Juno, the chair from her wedding. Keep it for when they come home." },
  },
  {
    id: "carpark", wave: 13, part: "3. Juno gets older", title: "The Car Park", art: "depths",
    hook: "The guard on duty starts keeping an eye on a blue car.",
    about: "Studio gate log, Wednesday. Juno has been coming here every week for thirty-nine years.",
    text: [
      "14:05. Juno, visitor for Block 9, arrived in the blue car. Still in the driver's seat.",
      "14:40. Went out with a cup of tea. She said she was tired of waiting for somebody who never gets any older. Asked me twice if I thought that was a terrible thing to say.",
      "15:10. Signed in. In all the years I've been on this gate I've never had to mark her absent.",
    ],
    quote: { who: "Juno, on her way past the gate", line: "They'd do it for me. That's the whole problem, isn't it? They are doing it for me." },
  },
  {
    id: "door", wave: 20, part: "4. The last visits", title: "The Colour of the Door", art: "door",
    hook: "A decorator's job at number 12.",
    about: "Juno is in her seventies. She wants the house to look just as you remember it.",
    text: [
      "Front door, two coats of blue. Customer wanted an exact match for the original. Said somebody was coming home after a long time away and she didn't want them walking past.",
      "Took a scraping by the lock. Brown all the way back to bare wood.",
      "Left that out when she asked how I'd got on. She stood on the pavement looking at the blue for ages. Then she smiled.",
    ],
    quote: { who: "Juno", line: "There. Now they'll know which house is ours." },
  },
  {
    id: "gran", wave: 22, part: "4. The last visits", title: "Juno's List", art: "echo",
    hook: "Someone else wears the red coat.",
    about: "Sixty-six years after you left. At eighty-three, Juno can no longer make the trip. Her granddaughter sends a friend this message after her first visit.",
    text: [
      "You should see this list Gran gave me. Wednesday, red coat so they'll know she sent me, take lunch. I asked how I was supposed to get lunch through the glass. She said, “You can't.” Like I was the one being weird about it.",
      "She wrote out exactly what to say first. Made me promise I'd say it word for word. Then there's “Don't tell them anything sad” and a whole page of stuff she's crossed out.",
      "I thought they'd look old. I know Gran told me twenty-one, but that's only five years older than me. I was standing there thinking, you used to do my gran's hair for school.",
      "I cried the whole way home on the bus.",
    ],
    quote: { who: "The last line on Juno's list, underlined for you", line: "You can stop whenever you like." },
  },
];

/** Where each visit falls in the story, for somebody who skipped it. */
const VISITS: Partial<Record<LineId, string>> = {
  juno_1: "Juno has heard the message you never sent.",
  juno_2: "A night shift at the pharmacy, then straight to the studio.",
  juno_3: "Juno counts the years on her fingers.",
  juno_5: "The first Wednesday after the wedding.",
  juno_7: "Your niece was much louder in the car.",
  juno_9: "Juno picks up where she left off that Sunday.",
  juno_11: "Juno comes straight from Mrs. Adeyemi's funeral.",
  juno_13: "An hour in the studio car park.",
  juno_15: "Juno has a question about your height.",
  juno_18: "A new coat of paint at number 12.",
  juno_20: "Juno's last visit in person.",
  gran_22: "Juno's granddaughter brings a list.",
};

/** What was said at each visit, in order: heard in play and kept in the archive. */
export const MEMORIES: { wave: number; who: string; line: string; short: string; about: string }[] = (Object.keys(LINE) as LineId[])
  .filter(id => LINE[id].wave)
  .map(id => {
    const { wave, who } = LINE[id];
    return { wave: wave!, who: who === "Juno" ? `Juno, ${junoAge(wave!)}` : who, line: textOf(id), short: quoteOf(id), about: VISITS[id] || "" };
  });

export interface Person {
  id: string; wave: number; name: string; role: string; bio: string; line: string;
}

export const PEOPLE: Person[] = [
  { id: "operator", wave: 0, name: "You", role: "The player from Block 9",
    bio: "You were twenty-one when you signed up. You'd raised Juno on your own, and by the time she was seventeen you were eight months behind on the rent. At least, by your count.",
    line: "I got that job on the ferries." },
  { id: "juno", wave: 0, name: "Juno", role: "Your little sister",
    bio: "Juno was seventeen when you left. You used to know where she was in the house by the sound of her voice. Now you see her on Wednesdays.",
    line: "A job on the ferries. You absolute liar." },
  { id: "vey", wave: 0, name: "Lucan Vey", role: "Host of the show",
    bio: "Lucan calls everyone “love”. He earns money on every wave. When he talks about the payouts, he always leads with what your family gets.",
    line: "Stay in, stay lively!" },
  { id: "adeyemi", wave: 1, name: "Mrs. Adeyemi", role: "Your landlady",
    bio: "She kept the books for number 12. Once the account was settled, she still came round to see how Juno was getting on.",
    line: "It was nine." },
  { id: "daughter", wave: 7, name: "Juno's daughter", role: "Your niece",
    bio: "Until she was three, the only place she'd seen you was on the telly. When Juno finally brought her to the studio, she managed a wave.",
    line: "My mum was little once and the person in the telly used to look after her." },
  { id: "warden", wave: 10, name: "Warden", role: "One of the show's star machines",
    bio: "Watch the ground under your feet. The Warden burns the spot it marks, so move as soon as the mark appears.", line: "" },
  { id: "seraph", wave: 10, name: "Seraph", role: "One of the show's star machines",
    bio: "When the Seraph disappears, check your flanks. It strikes from beside you.", line: "" },
  { id: "cherub", wave: 10, name: "Cherub", role: "One of the show's star machines",
    bio: "The Cherub closes in the safe area around you. Its pulse can briefly disable sprinting and reloading.", line: "" },
];

/** Outside, counted from the night you left. */
export const TIMELINE: { wave: number; when: string; what: string }[] = [
  { wave: 0, when: "Day one", what: "At 21, you tell Juno, 17, you've found work on the ferries. The number 40 takes you to the TV studio." },
  { wave: 1, when: "3 years", what: "Juno, 20, knows where you went. The show cleared the rent on your first night." },
  { wave: 3, when: "9 years", what: "Juno is 26. You're still 21." },
  { wave: 5, when: "15 years", what: "Juno marries Femi at 32. Your seat in the front row stays empty." },
  { wave: 7, when: "21 years", what: "Juno, 38, brings her three-year-old daughter to the studio." },
  { wave: 9, when: "27 years", what: "At 44, Juno forgives you for that Sunday and sings the last line." },
  { wave: 11, when: "33 years", what: "Juno is 50 when she buries Mrs. Adeyemi." },
  { wave: 13, when: "39 years", what: "At 56, Juno spends an hour in the car park before signing in." },
  { wave: 18, when: "54 years", what: "Juno, 71, has the door at number 12 painted blue. She remembers it that way." },
  { wave: 20, when: "60 years", what: "At 77, Juno makes her last visit in person." },
  { wave: 22, when: "66 years", what: "Juno is 83. Her granddaughter takes over Wednesdays." },
];

/** Things lying about in Grid 07 that can be read where they are (story_beats.ts puts them there).
 *  `at` is world x, y, z; `ry` turns the face toward the reader. */
export interface Beat {
  id: string; place: string; title: string; look: "paper" | "chalk" | "screen" | "door" | "plate";
  at: [number, number, number]; ry: number; face: string[]; text: string[];
}

const QUARTER = Math.PI / 2;
export const BEATS: Beat[] = [
  { id: "drawing", place: "The yard, facing where you wake", title: "A child's drawing", look: "paper",
    at: [-2.9, 1.35, 4], ry: 0, face: ["crane"],
    text: [
      "Two figures in crayon under a crane. One wears a crown.",
      "On the back, in Juno's hand — “My little girl thinks you work on a building site. That's you with the crown.”",
    ] },
  { id: "tally", place: "South-west block", title: "Somebody was counting waves", look: "chalk",
    at: [-13, 1.4, 60], ry: Math.PI, face: ["|||| |||| ||||", "|||| |||| ||||", "|||| ||"],
    text: [
      "A player kept count here, one scratch per wave.",
      "Every four strokes they've written “12 years”. The last group stops at two.",
    ] },
  { id: "method", place: "South-east block", title: "The show's rules for staff", look: "paper",
    at: [16, 1.45, 60], ry: Math.PI, face: ["SHOW NOTES", "1. PAY THE FAMILY", "2. LET THEM VISIT", "3. KEEP THEM IN"],
    text: [
      "Staff instructions — Pay families promptly and in full. Approve visits. If a visitor mentions leaving the Grid, cut their microphone immediately.",
      "In the margin, “Block 9's sister picks her words very carefully.” A second hand replies, “Good. Leave her mic on.”",
    ] },
  { id: "cores", place: "Lift core A", title: "Visiting hours", look: "plate",
    at: [-31.4, 1.5, 0], ry: 0, face: ["VISITING HOURS", "WEDNESDAY, 2 to 4", "Please do not shout"],
    text: [
      "Wednesdays, 2–4 pm. Please do not shout at the players.",
      "Scratched into the plate below — “They can hear us. They just can't answer.”",
    ] },
  { id: "kettle", place: "Lift core B", title: "Juno's notes for visiting you", look: "paper",
    at: [31.4, 1.45, 0], ry: 0, face: ["WEDNESDAYS", "bring lunch", "tell them the gossip", "don't cry"],
    text: [
      "Juno's Wednesday list — “Pack lunch. Catch them up on the gossip. Keep the sad bits to yourself. Don't cry against the glass. It leaves marks.”",
      "She's crossed out “Don't stay too long.”",
    ] },
  { id: "clocks", place: "North wall", title: "One wave is three years", look: "chalk",
    at: [-8, 1.7, -37.97], ry: 0, face: ["1 WAVE =", "3 YEARS OUT THERE"],
    text: [
      "In chalk, above a column of sums — “One wave in here is three years out there.”",
      "Someone's been working out how old their children are. The last answer has been rubbed away.",
    ] },
  { id: "roster", place: "West wall", title: "What the show has paid for", look: "paper",
    at: [-64, 1.5, 60], ry: QUARTER, face: ["NUMBER 12", "rent  PAID", "teeth  PAID", "roof  PAID"],
    text: [
      "Number 12, expenses paid in full — rent arrears, pharmacy tuition, wedding, dental work, replacement roof.",
      "For staff only — “Sister requests we suspend payments and send the player home. Do not pass this on.”",
    ] },
  { id: "gate", place: "By the exits", title: "The visitors' book", look: "paper",
    at: [20, 1.45, 116], ry: Math.PI, face: ["VISITORS", "Juno, number 12", "Juno, number 12", "Juno, number 12"],
    text: [
      "“Juno, number 12” fills the page.",
      "At the top she signs in one quick loop. By the bottom, each letter wavers on its own.",
    ] },
  { id: "screen", place: "West End Market", title: "The chip shop screen", look: "screen",
    at: [-43.55, 2, 142], ry: QUARTER, face: ["LIVE TONIGHT", "BLOCK 9 HOLDS!", "stay in, stay lively"],
    text: [
      "Juno was eating chips here the night she looked up and saw you holding a gun on live television.",
      "Tonight you're on the same screen. You haven't aged a day.",
    ] },
  { id: "pharmacy", place: "East Pharmacy", title: "Juno's work rota", look: "paper",
    at: [43.55, 1.5, 142], ry: -QUARTER, face: ["NIGHT SHIFTS", "Mon  Juno", "Tue  Juno", "Wed  VISITING"],
    text: [
      "Juno's name fills the night column except for one shift.",
      "“Wednesday — Visiting day. Please stop asking Juno to swap.”",
    ] },
  { id: "poster", place: "Civic Records", title: "Your phone, handed in", look: "paper",
    at: [-43.45, 1.5, 170], ry: QUARTER, face: ["FOUND", "ON NUMBER 40", "ONE PHONE"],
    text: [
      "Lost property, route 40 — One phone. Collected by Juno, number 12.",
      "Your unfinished message was still on it. She waited until she got home to play it.",
    ] },
  { id: "door", place: "Union Street", title: "Your front door", look: "door",
    at: [43.45, 0, 172], ry: -QUARTER, face: ["12"],
    text: [
      "The door to number 12 stands on its own. There's no house behind it.",
      "The blue paint is fresh. Where the key scratched the lock, you can see the brown you remember.",
    ] },
  { id: "statue", place: "The square", title: "A statue of Lucan Vey", look: "plate",
    at: [0, 0.95, 172.4], ry: Math.PI, face: ["LUCAN VEY", "Bringing families", "together"],
    text: [
      "Lucan Vey paid for his own statue. The inscription reads “Bringing families together”.",
      "They've replaced the date so often the screw holes have worn through.",
    ] },
  { id: "barrier", place: "District Closed", title: "A message from Juno", look: "chalk",
    at: [-12, 0.46, 228.84], ry: Math.PI, face: ["HAVE YOU", "EATEN?"],
    text: [
      "“Have you eaten?” Juno used to ask you that as soon as you came through the door.",
      "She's chalked it where the cameras can see. Each time she traces the letters, her hand shakes a little more.",
    ] },
];
