// The story of UNKNW, "The Ferry Job". Every name here is original to this game.
// One rule: every wave you survive, three years pass outside, and your sister gets older.
// Players open these pages in any order and may have skipped every scene, so each one has to make sense
// by itself: `about` says in plain words who, when and why, then comes the document. Whole sentences, no
// riddles. Only Juno's list, after wave 22, says that you can stop. What hides under the story is in CLAUDE.md.
// `wave` is the wave that has to be cleared to recover an entry; 0 is open from the start.
import { LINE, junoAge, quoteOf, textOf, type LineId } from "./juno";

/** The whole premise, first thing on the Story page. */
export const PREMISE = [
  "You are 21. You live with your little sister, Juno, who is 17. It is just the two of you, you are eight months behind with the rent, and you are about to lose your home.",
  "So you signed up for a TV show. It puts people in an arena called the Grid and sends waves of machines in to attack them. For every wave you survive, the show pays your family.",
  "You didn't want Juno to worry, so you told her you had a job on a ferry.",
  "What the show didn't tell you is that time runs differently in there. Each wave you survive is three years outside. You stay 21. Juno grows up, and then grows old, without you. She visits whenever she can.",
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
    hook: "The message you recorded for Juno the night you left.",
    about: "You recorded this for Juno on the bus to the TV studio. There is no ferry job. You never got to send it, because the bus arrived.",
    text: [
      "Juno, it's me. Listen, I got that job on the ferries. It's all night crossings, so I'll be away for a while. Don't laugh. I know I get sick on the number 40 bus.",
      "The first money comes on Friday. Take it straight to Mrs. Adeyemi for the rent, before she puts us out. We owe her eight months. She'll say it's nine. It's eight.",
      "And, Juno, about Sunday. You came in singing, and I'd just been adding up what we owe, and I said you were a weight round my neck. You're not a weight. You stopped singing. You didn't even finish the song, and I",
    ],
    quote: { who: "Your form for the show, under 'Why did you volunteer?'", line: "To pay the rent." },
  },
  {
    id: "grid", wave: 0, part: "1. The lie", title: "How the Show Works", art: "grid",
    hook: "The host's notes for your first night on TV.",
    about: "Lucan Vey hosts the show. These are the cards he read from on the night you went in. He crossed some lines out before he went on air.",
    text: [
      "CARD 1. Good evening, Meridian! Welcome to the show that pays your debts. Tonight's player comes all the way from Block 9. ~~Block 9 is a dump.~~ Isn't that lovely.",
      "CARD 2. For every wave the player survives, we pay their family. First we pay what they owe. After that we pay for whatever the family needs. When the player goes down, the money stops.",
      "CARD 3. One wave in the Grid is three years out here. The player won't get any older. The family will. ~~The player has not been told this.~~ Let's not dwell on it.",
      "(Note to staff: if the family asks to visit, always say yes. Viewers love it.)",
    ],
    quote: { who: "Lucan Vey, when he thought his microphone was off", line: "Don't tell me how old the sister is now. I don't want to know." },
  },
  {
    id: "relay", wave: 1, part: "1. The lie", title: "The Rent Is Paid", art: "relay",
    hook: "Your landlady works out where you really went.",
    about: "Mrs. Adeyemi is your landlady. She writes down every payment in a rent book. This is the page for your house, number 12, from the week you left.",
    text: [
      "Number 12 owes me eight months' rent. No, nine. I have counted it twice.",
      "All of it was paid last night, in one go. The bank says the money is from a ferry company. No ferry company pays anybody that much.",
      "Then I saw the player on the television. I know that face. The sister was in the chip shop, watching the same screen. She had stopped eating. I sat down next to her.",
    ],
    quote: { who: "Mrs. Adeyemi, at the bottom of the page", line: "The rent is paid, but somebody still has to look after that girl." },
  },
  {
    id: "older", wave: 3, part: "2. Juno grows up", title: "Older Than You", art: "clocks",
    hook: "Two people who work on the show notice Juno's age.",
    about: "Nine years after you left. Dana and Remi work in the show's control room. They are messaging each other during a live episode while Juno waits to see you.",
    text: [
      "DANA: the player's little sister is here again",
      "REMI: she comes every Wednesday, so what",
      "DANA: she was 17 when we started. she's 26 now. the player is still 21",
      "REMI: that's how the show works",
      "DANA: she's the big sister now. and she brought two packed lunches. one for herself and one for the player",
      "REMI: they can't eat it, they're behind glass",
      "DANA: she knows. she brings it anyway",
    ],
    quote: { who: "Juno, signing the visitors' book that day. She had crossed out 'little sister'", line: "Big sister." },
  },
  {
    id: "chair", wave: 5, part: "2. Juno grows up", title: "The Empty Chair", art: "returned",
    hook: "Juno gets married and keeps a seat for you.",
    about: "Fifteen years after you left, Juno marries a dentist called Femi. Mrs. Adeyemi, who has looked after her since you went, tells another guest about the empty chair in the front row.",
    text: [
      "That chair is for the one on the television. I told Juno it was morbid, putting out a chair as if somebody had died. She said, they're not dead, they're on channel four.",
      "Nobody wanted to sit near it. So I did. I talked to it all evening. I told it all the gossip from our street.",
      "And I told it she looked beautiful. Somebody ought to tell them that.",
    ],
    quote: { who: "Femi, the groom, looking at the chair", line: "Should I go over and say hello to it?" },
  },
  {
    id: "telly", wave: 7, part: "2. Juno grows up", title: "Somebody on the Telly", art: "shadow",
    hook: "Your niece writes about you for school.",
    about: "Twenty-one years after you left, Juno has a little girl. She has only ever seen you on TV. A couple of years later she wrote this for school, when she was five. The title was 'A person in my family'.",
    text: [
      "The person in my family lives in the telly. They looked after my mum when she was little.",
      "My mum is old but they are not old. I asked why and she said it is complicated.",
      "I went to see them. I was shy so I did not say hello. Then I did wave but I don't know if they saw.",
    ],
    quote: { who: "Her teacher, in green pen", line: "What a great imagination!" },
  },
  {
    id: "song", wave: 9, part: "3. Juno gets older", title: "The Song She Never Finished", art: "choir",
    hook: "Why Juno stopped singing, and how she started again.",
    about: "Twenty-seven years after you left. Juno writes in her diary about the argument you had on the Sunday before you went, and about the song she was singing.",
    text: [
      "I came in singing. You were at the table with all the bills. I'd got as far as the last line when you said I was a weight round your neck. I stopped. A few days later you were gone.",
      "It's only the song I made up when I was little, for the nights you worked late. Who's that rowing in the dark? One more crossing, one more mark. Cold black water, wind and foam. And then there's one more line.",
      "I've never sung that last line since. It feels as if finishing the song means you're not coming back to hear it.",
      "I'm 44. I've been angry with you for longer than I ever lived with you. I'm going to go in on Wednesday and finish it.",
    ],
    quote: { who: "Juno's diary, that Wednesday: the last line", line: "Let go the oars, you're home." },
  },
  {
    id: "adeyemi", wave: 11, part: "3. Juno gets older", title: "Goodbye, Mrs. Adeyemi", art: "architect",
    hook: "What Juno said at your landlady's funeral.",
    about: "Thirty-three years after you left, Mrs. Adeyemi dies. She was your landlady, and she became the closest thing to a mother that Juno had. This is Juno's speech at her funeral.",
    text: [
      "When I was 17, the only family I had went away. Mrs. Adeyemi came round about the rent. The rent had already been paid. She came round the next day as well, and she brought dinner.",
      "She told me I couldn't cook. She told me the man I was marrying was boring. She was right both times, and I married him anyway.",
      "My family paid her everything we owed. They always said it was eight months. She always said it was nine. I have checked. It was nine.",
    ],
    quote: { who: "Mrs. Adeyemi's will", line: "To Juno, the empty chair from her wedding. Keep it for when they come home." },
  },
  {
    id: "carpark", wave: 13, part: "3. Juno gets older", title: "The Day She Nearly Didn't Come", art: "depths",
    hook: "Juno sits outside in her car and can't make herself go in.",
    about: "Thirty-nine years after you left. Juno is 56 and has visited you every single Wednesday. The guard at the studio gate keeps a log of who arrives.",
    text: [
      "14:05. Juno's blue car is here, same as every Wednesday. She hasn't got out.",
      "14:40. She is still sitting there. I took her a cup of tea. She said she's tired of waiting for someone who never gets any older, and that she feels terrible for saying it.",
      "15:10. She went in. I've worked here for years and she has never missed a visit.",
    ],
    quote: { who: "Juno, to the guard, on her way in", line: "They'd do it for me. That's the whole problem, isn't it? They are doing it for me." },
  },
  {
    id: "door", wave: 20, part: "4. The last visits", title: "The Wrong Colour Door", art: "door",
    hook: "Juno paints the front door so you can find your way home.",
    about: "Juno is in her seventies and starting to forget things. She asks a decorator to paint the front door the way it was when you lived there. This is his note about the job.",
    text: [
      "The customer wants her front door painted blue. She says it was always blue. She wants it to look the same for when somebody comes home.",
      "I scraped off a bit of the old paint to check. It was brown underneath. It has never been blue.",
      "I didn't tell her. I painted it blue. She stood and looked at it for a long time, and she was so happy.",
    ],
    quote: { who: "Juno", line: "There. Now they'll know which house is ours." },
  },
  {
    id: "gran", wave: 22, part: "4. The last visits", title: "Juno's List", art: "echo",
    hook: "Juno can't visit any more, so she sends someone.",
    about: "Sixty-six years after you left, Juno is 83 and too weak to travel. Her granddaughter is 16 and has never met you. Juno gave her a list for the visits. She talks about it in a voice message to a friend.",
    text: [
      "So Gran wrote me a list. It says go on a Wednesday. It says wear her red coat, so they know who sent me. It says bring lunch, even though you can't give it to them. She even wrote down how I have to start, and she made me promise not to change it.",
      "Then it says, don't tell them anything sad. And under that there's a whole page of sad things, and she's crossed them all out.",
      "They're 21. They're five years older than me. And they used to do my gran's hair for school. I cried on the bus the whole way home.",
    ],
    quote: { who: "The last line of Juno's list. She has underlined it, and it isn't for her granddaughter", line: "You can stop whenever you like." },
  },
];

/** Where each visit falls in the story, for somebody who skipped it. */
const VISITS: Partial<Record<LineId, string>> = {
  juno_1: "Her first visit. She has found out there was never a ferry job.",
  juno_2: "She has a job now, and she comes to see you every Wednesday.",
  juno_3: "She tells you what the show hasn't: three years pass for every wave.",
  juno_5: "She got married, and you weren't there.",
  juno_7: "She brings her three-year-old daughter to meet you.",
  juno_9: "She forgives you for what you said the Sunday before you left.",
  juno_11: "Your landlady has died. She had looked after Juno since you went.",
  juno_13: "For the first time, she nearly didn't come.",
  juno_15: "She is starting to forget what living with you was like.",
  juno_18: "She has painted the front door. It used to be brown.",
  juno_20: "The last time she comes herself.",
  gran_22: "Juno is too weak to travel, so her granddaughter comes instead.",
};

/** What was said at each visit, in order: heard in play and kept in the archive. */
export const MEMORIES: { wave: number; who: string; line: string; short: string; about: string }[] = (Object.keys(LINE) as LineId[])
  .filter(id => LINE[id].wave)
  .map(id => {
    const { wave, who } = LINE[id];
    return { wave: wave!, who: who === "Juno" ? `Juno, ${junoAge(wave!)}` : who, line: textOf(id), short: quoteOf(id), about: VISITS[id] || "" };
  });

export interface Person {
  id: string; wave: number; name: string; role: string; art: string; bio: string; line: string;
}

export const PEOPLE: Person[] = [
  { id: "operator", wave: 0, name: "You", role: "The player from Block 9", art: "operator",
    bio: "You are 21 and you brought your sister up by yourself. You joined the show to pay eight months of rent, and told her you had a job on a ferry. However long you are in the Grid, you stay 21.",
    line: "I got that job on the ferries." },
  { id: "juno", wave: 0, name: "Juno", role: "Your little sister", art: "juno",
    bio: "She was 17 when you left. She is funny, stubborn and always singing. For every wave you survive she gets three years older, so before long she is older than you. She visits every Wednesday.",
    line: "A job on the ferries. You absolute liar." },
  { id: "vey", wave: 0, name: "Lucan Vey", role: "Host of the show", art: "vey",
    bio: "He smiles, he calls everybody 'love', and he makes money for as long as you keep fighting. Your family gets paid too, and he makes sure everybody remembers it.",
    line: "Stay in, stay lively!" },
  { id: "adeyemi", wave: 1, name: "Mrs. Adeyemi", role: "Your landlady", art: "noor",
    bio: "You owed her rent. You said eight months and she said nine. When you left, she started checking on Juno, and she never stopped. She more or less brought her up.",
    line: "It was nine." },
  { id: "daughter", wave: 7, name: "Juno's daughter", role: "Your niece", art: "juno",
    bio: "She has only ever seen you on TV, so when she was little she thought you lived inside it. She was too shy to say hello, but she waved.",
    line: "The person in my family lives in the telly." },
  { id: "warden", wave: 10, name: "Warden", role: "One of the show's star machines", art: "warden",
    bio: "It marks the ground you are standing on, then burns it. Move as soon as you see the mark.", line: "" },
  { id: "seraph", wave: 10, name: "Seraph", role: "One of the show's star machines", art: "seraph",
    bio: "It vanishes, then attacks from beside you.", line: "" },
  { id: "cherub", wave: 10, name: "Cherub", role: "One of the show's star machines", art: "cherub",
    bio: "It shrinks the safe ground around you, and it can stop you sprinting and reloading.", line: "" },
];

/** Outside, counted from the night you left. */
export const TIMELINE: { wave: number; when: string; what: string }[] = [
  { wave: 0, when: "Day one", what: "You are 21 and Juno is 17. You tell her you have a job on a ferry, and take the bus to the TV studio." },
  { wave: 1, when: "3 years", what: "Juno is 20. The rent was paid on your first night. She knows you lied about the ferry." },
  { wave: 3, when: "9 years", what: "Juno is 26. You are still 21, so she is older than you now." },
  { wave: 5, when: "15 years", what: "Juno is 32. She marries Femi and keeps an empty chair for you at the wedding." },
  { wave: 7, when: "21 years", what: "Juno is 38. She brings her daughter to meet you." },
  { wave: 9, when: "27 years", what: "Juno is 44. She forgives you, and finishes the song she stopped singing the Sunday before you left." },
  { wave: 11, when: "33 years", what: "Juno is 50. Mrs. Adeyemi, who looked after her, dies." },
  { wave: 13, when: "39 years", what: "Juno is 56. She nearly misses a visit for the first time." },
  { wave: 18, when: "54 years", what: "Juno is 71. She paints the front door blue so you can find it. It used to be brown." },
  { wave: 20, when: "60 years", what: "Juno is 77. It is the last time she comes herself." },
  { wave: 22, when: "66 years", what: "Juno is 83 and can't travel any more. Her granddaughter visits you instead." },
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
      "A crayon drawing of two people and a crane. One of the people is wearing a crown.",
      "Juno has written on the back: My daughter drew this. She thinks you work on a building site. You're the one with the crown.",
    ] },
  { id: "tally", place: "South-west block", title: "Somebody was counting waves", look: "chalk",
    at: [-13, 1.4, 60], ry: Math.PI, face: ["|||| |||| ||||", "|||| |||| ||||", "|||| ||"],
    text: [
      "Another player was here before you. They scratched one line on the wall for every wave they survived.",
      "Next to every group of four they wrote '12 years'. The last group is not finished.",
    ] },
  { id: "method", place: "South-east block", title: "The show's rules for staff", look: "paper",
    at: [16, 1.45, 60], ry: Math.PI, face: ["SHOW NOTES", "1. PAY THE FAMILY", "2. LET THEM VISIT", "3. KEEP THEM IN"],
    text: [
      "How to keep a player fighting. 1. Pay the family well. 2. Let the family visit. 3. Never let the player think about leaving. If a visitor brings it up, turn the sound off.",
      "Somebody has written underneath: The sister in Block 9 is always very careful what she says. And somebody has answered: Good. Leave her sound on.",
    ] },
  { id: "cores", place: "Lift core A", title: "Visiting hours", look: "plate",
    at: [-31.4, 1.5, 0], ry: 0, face: ["VISITING HOURS", "WEDNESDAY, 2 to 4", "Please do not shout"],
    text: [
      "Visiting hours are Wednesday, two until four. Please do not shout at the players.",
      "A visitor has scratched underneath: They can hear us. They just can't answer.",
    ] },
  { id: "kettle", place: "Lift core B", title: "Juno's notes for visiting you", look: "paper",
    at: [31.4, 1.45, 0], ry: 0, face: ["WEDNESDAYS", "bring lunch", "tell them the gossip", "don't cry"],
    text: [
      "A list in Juno's handwriting. Wednesdays: bring lunch. Tell them the gossip. Don't tell them anything sad.",
      "Don't cry on the glass, it leaves marks. Don't stay too long. She has crossed out that last one.",
    ] },
  { id: "clocks", place: "North wall", title: "One wave is three years", look: "chalk",
    at: [-8, 1.7, -37.97], ry: 0, face: ["1 WAVE =", "3 YEARS OUT THERE"],
    text: [
      "Another player worked it out and wrote it on the wall: one wave in here is three years out there.",
      "Below it they added up how old their children would be. They rubbed out the last answer.",
    ] },
  { id: "roster", place: "West wall", title: "What the show has paid for", look: "paper",
    at: [-64, 1.5, 60], ry: QUARTER, face: ["NUMBER 12", "rent  PAID", "teeth  PAID", "roof  PAID"],
    text: [
      "A list of everything your fighting has paid for at home. The rent. Juno's pharmacy course. Her wedding. Her teeth. A new roof.",
      "A note at the bottom: The sister has asked us to stop the money and send the player home. Do not tell the player.",
    ] },
  { id: "gate", place: "By the exits", title: "The visitors' book", look: "paper",
    at: [20, 1.45, 116], ry: Math.PI, face: ["VISITORS", "Juno, number 12", "Juno, number 12", "Juno, number 12"],
    text: [
      "Everybody who visits has to sign in. Juno's name is on every line, all the way down the page.",
      "At the top her writing is quick and round. At the bottom it is slow and shaky.",
    ] },
  { id: "screen", place: "West End Market", title: "The chip shop screen", look: "screen",
    at: [-43.55, 2, 142], ry: QUARTER, face: ["LIVE TONIGHT", "BLOCK 9 HOLDS!", "stay in, stay lively"],
    text: [
      "This is the chip shop where Juno found out. She looked up from her chips and saw you on this screen, fighting.",
      "You are still on it tonight. You look exactly the same.",
    ] },
  { id: "pharmacy", place: "East Pharmacy", title: "Juno's work rota", look: "paper",
    at: [43.55, 1.5, 142], ry: -QUARTER, face: ["NIGHT SHIFTS", "Mon  Juno", "Tue  Juno", "Wed  VISITING"],
    text: [
      "This is the pharmacy where Juno works. She does every night shift except Wednesday.",
      "Next to Wednesday it says: Juno is visiting. Don't ask her to swap.",
    ] },
  { id: "poster", place: "Civic Records", title: "Your phone, handed in", look: "paper",
    at: [-43.45, 1.5, 170], ry: QUARTER, face: ["FOUND", "ON NUMBER 40", "ONE PHONE"],
    text: [
      "Found on the number 40 bus: one phone, with a voice message that was never sent. It's yours.",
      "Collected by Juno. She waited until she got home to listen to it.",
    ] },
  { id: "door", place: "Union Street", title: "Your front door", look: "door",
    at: [43.45, 0, 172], ry: -QUARTER, face: ["12"],
    text: [
      "Number 12. This is your front door, but there's no house behind it. It has just been painted blue.",
      "The paint is scratched around the lock. It's brown underneath. When you lived here, the door was always brown.",
    ] },
  { id: "statue", place: "The square", title: "A statue of Lucan Vey", look: "plate",
    at: [0, 0.95, 172.4], ry: Math.PI, face: ["LUCAN VEY", "Bringing families", "together"],
    text: [
      "The show's host paid for a statue of himself. The sign says: Lucan Vey, bringing families together.",
      "The show has been running for so long that the date has been changed again and again.",
    ] },
  { id: "barrier", place: "District Closed", title: "A message from Juno", look: "chalk",
    at: [-12, 0.46, 228.84], ry: Math.PI, face: ["HAVE YOU", "EATEN?"],
    text: [
      "'Have you eaten?' It's what Juno always used to ask you when you got home.",
      "She has written it here in chalk, where the cameras can see it. She has gone over it many times, and her writing gets shakier.",
    ] },
];
