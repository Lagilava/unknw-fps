// Every line of the story, as it is shown: there are no voices, only these words (asked for).
// `say` is one subtitle at a time, or [subtitle, extra seconds to hold it]. "♪" marks what Juno sings.
// `wave` is the week the visit follows. `quote` picks the lines shown where there is room for one.
// The first letters of Juno's nine visits, in order, spell what the show will not let her say (CLAUDE.md, "The story").
export type Said = string | [text: string, hold: number];
export interface Line { who: string; wave?: number; quote?: number[]; say: Said[] }

const LINES = {
  // ── The first scene ──
  sunday_song: { who: "Juno", say: ["♪ Oh, who's that rowing in the dark?", "♪ It's cold black water, wind and rain and foam."] },
  sunday_you: { who: "You", say: ["Juno, please. I'm adding up what we owe.", ["You're like a weight round my neck.", 1.2]] },
  you_ferry: { who: "You", say: [
    "Juno, it's me.",
    "Listen, I got that job on the ferries.",
    "It's all night crossings, and it's for a whole year. I know. I'm sorry.",
    "Don't laugh. I know I get sick on the number 40 bus.",
    "They pay it all in one go, at the end. It's enough to clear everything we owe Mrs. Adeyemi.",
    "Eight months' rent. She'll say it's nine. It's eight.",
    "There's some money in the biscuit tin. Make it last, and stay in school.",
    ["And, Juno, about Sunday.", .8],
    "You came in singing, and I said you were a weight round my neck.",
    ["You're not a weight.", 1],
    ["You stopped singing. You didn't even finish the song, and I", .2]] },
  bus_stop: { who: "The bus", say: ["Next stop, Meridian Television Studios.", "Contestants, please have your forms ready."] },
  vey_welcome: { who: "Lucan Vey", say: [
    "Good evening, Meridian! Welcome to the show that pays your debts.",
    "Tonight, all the way from Block 9, somebody who owes eight months' rent. Isn't that lovely.",
    "The rules are simple. One wave a week, for fifty-two weeks.",
    "Between shows, we freeze them. They won't move, and they won't age a day.",
    "Last the whole year, and we pay every penny they owe.",
    "Go down before that, and the family gets nothing.",
    "Stay in, stay lively!"] },
  vey_stop: { who: "Lucan Vey", say: ["No. No, you're doing so well. Pick up the gun.", "Pick it up, love. If you stop, you get nothing.", "Think of your sister."] },

  // ── The visits ──
  juno_1: { who: "Juno", wave: 1, quote: [2, 3], say: [
    "Listen. They freeze you till the next show, so you can hear me, but you can't move and you can't answer. Good.",
    "The bus company found your phone, so I've heard your message.",
    "A job on the ferries.",
    ["You absolute liar.", .8],
    "I was in the chip shop, and I looked up, and there you were on the big screen with a gun, and I got vinegar all down my top.",
    "It's been a week. I've felt sick every single day of it.",
    "They let families visit on Wednesdays, so I'll come on Wednesdays.",
    "But you still said what you said, so don't think we're all right."] },
  juno_2: { who: "Juno", wave: 2, quote: [4, 5], say: [
    "All right? I've come straight from school.",
    "My teacher asked where you were, and I said you'd got a job on the ferries. It just came out.",
    "There's things I'm not allowed to tell you. They switch the sound off. So I have to be careful how I start.",
    "I've put your shoes by the front door, for when you come home.",
    "They're horrible shoes. They're the same brown as the door.",
    ["♪ Oh, who's that rowing in the dark? It's cold black water, wind and rain and foam.", .8],
    "There's one more line. I can't do it. Not since that Sunday.",
    "See you Wednesday."] },
  juno_4: { who: "Juno", wave: 4, quote: [3], say: [
    "You'll have to forgive me for last week. I had a maths test, and then Mrs. Adeyemi came up about the rent.",
    "I told her you get paid at the end of the year. She said she can't eat the end of the year.",
    "So I'm going to pay her a bit at a time. Don't worry about how.",
    "Everybody at school watches you now. There's a girl in my class with your face on her lunchbox.",
    ["I had to ask her for a pen.", .8],
    "See you Wednesday."] },
  juno_7: { who: "Juno", wave: 7, quote: [0, 1], say: [
    "I've got a job!",
    "It's at the library, after school. I put the books back, and I tell old men to be quiet.",
    "I've got a badge and everything.",
    "It's only till you're home. Somebody has to pay the rent, and you're in there.",
    "I know why you did it. You did it for me.",
    ["I just think you could have asked me first.", 1]] },
  juno_11: { who: "Juno", wave: 11, quote: [4], say: [
    "Three weeks I've missed. I'm sorry. I was asleep. I got in from work, and I sat down, and I was asleep.",
    "They've given me the late shift. I lock up at ten, and then I get the number 40 home.",
    "Last week I slept right through our stop. I woke up at the depot.",
    "The driver was nice about it. He wakes me up now, when it's our stop.",
    ["It was your birthday on Sunday. You're twenty-two. You don't look it.", .8],
    "I had some cake for you. It was toast. I put a candle in it."] },
  juno_16: { who: "Juno", wave: 16, quote: [4, 5], say: [
    "Don't be cross.",
    "I've stopped going to school on Fridays. It's an extra shift, and it's nearly a week's rent.",
    "I'll catch up. I always catch up.",
    "You used to do this, didn't you? You used to come in late and say you'd already eaten.",
    ["I used to believe you.", 1.2],
    "Mrs. Adeyemi leaves a plate outside my door now. She says it's leftovers. It's never leftovers."] },
  juno_21: { who: "Juno", wave: 21, quote: [4], say: [
    "Oh, don't look at me. I look terrible.",
    "I put my library badge in the fridge last night. I had the milk in my bag.",
    "I was at the kitchen table, adding up what we owe, and somebody went past the window singing.",
    ["And I was so tired, I nearly shouted at them.", 1.2],
    "So I get it now, about that Sunday. You weren't cross with me. You were just tired.",
    ["That's all. I came to say I get it.", 1]] },
  juno_26: { who: "Juno", wave: 26, quote: [3, 4], say: [
    "Well, I'm eighteen.",
    "Mrs. Adeyemi made a cake, a real one. She lit an extra candle for you.",
    "We're halfway. Twenty-six weeks done, and twenty-six to go.",
    "I've been practising the end of that song, on the bus. I'm going to sing you the last line when you get home.",
    ["So you have to come home. That's the deal.", 1]] },
  juno_31: { who: "Juno", wave: 31, quote: [2], say: [
    "Not long today. I'm on at five.",
    "I know I've missed a few. I keep falling asleep before I get here.",
    "There's a calendar on the kitchen wall. Twenty-one squares left, and then you're out.",
    "I've nearly paid off Mrs. Adeyemi, all by myself. She won't even count it any more. She just puts it in a drawer.",
    "And I've told you everything now. Everything I came to tell you. It took me long enough.",
    ["Sorry. I'm just tired.", 1.4],
    "See you Wednesday."] },

  // ── She stops coming ──
  nobody_36: { who: "Loudspeaker", wave: 36, quote: [0], say: ["Visiting time is over."] },
  vey_40: { who: "Lucan Vey", wave: 40, quote: [1], say: [
    "Evening, love. Only me.",
    "You'll have noticed your sister's not been in. She's busy. Exams.",
    "She sends her love. She says keep going.",
    ["Twelve weeks left. Nobody has ever got this far. The whole country's watching you.", .8],
    ["Nobody tells them. Not until it's over.", 1]] },
  adeyemi_44: { who: "Mrs. Adeyemi", wave: 44, quote: [2], say: [
    "You know me. I'm Mrs. Adeyemi, from downstairs.",
    "They said I could come in if I kept it cheerful. So I'll have to be quick.",
    ["Juno died, my love. It was eleven weeks ago.", 2.4],
    "They've kept it from you because of the show. I don't think that's right.",
    ["She was on her way home from work, and", .1]] },
  sound_off: { who: "", say: [["(The studio has switched the sound off.)", 2.6]] },

  // ── Week 52 ──
  vey_win: { who: "Lucan Vey", say: [
    "Fifty-two weeks! They've only gone and done it!",
    "Every penny they owe, paid in full.",
    ["You can go home now, love.", .8]] },
  end_told: { who: "Mrs. Adeyemi", say: [
    "There you are. Don't get up yet.",
    "I said I'd be the one to tell you the rest. They can't switch the sound off in here.",
    "It was a Thursday night. Juno was on the late shift at the library.",
    ["She'd been at school all day, and she'd worked every night that week.", .8],
    "She locked up at ten, and she went out to get the bus home.",
    ["She was so tired. She stepped off the kerb, and she didn't look.", .6],
    ["It was the number 40.", 1.6],
    ["The driver knew her. He used to wake her up when it was her stop.", 1],
    ["It was quick. They told me it was quick, and I've decided to believe them.", 1]] },
  end_rent: { who: "Mrs. Adeyemi", say: [
    "The show's paid me your rent. I put it in the drawer with the rest.",
    ["Juno had already paid it, you see. A bit every week. She'd only just finished.", 1],
    ["It was nine months, by the way. She checked.", .6]] },
  end_shoes: { who: "Mrs. Adeyemi", say: [["Your shoes are by the front door. I've left them where she put them.", 1.2]] },
  end_song: { who: "Mrs. Adeyemi", say: [
    "And this was in her coat. It's the end of that song of hers.",
    ["She wrote it down, for when you got back.", 1]] },
  last_song: { who: "Juno's note", say: [["♪ It's cold black water, wind and rain and foam.", 1.6], ["♪ Let go the oars, you're home.", 3]] },

  // ── If you put the gun down while she is alive ──
  alive_wake: { who: "Juno", say: [
    ["You're awake.", 1],
    "Don't you dare say anything.",
    "You told me you had a job on the ferries.",
    "I stood at that glass, going on and on, and you never moved, and I didn't know if you could hear me."] },
  alive_letters: { who: "Juno", say: [["I was spelling it out for you. One letter at a time.", .8]] },
  alive_ferry: { who: "You", say: [["Ferry was late.", .8]] },
  alive_home: { who: "Juno", say: ["We still owe the rent, you know.", ["Come on. I'll sing you the end of it on the bus.", .6]] },
  alive_song: { who: "Juno", say: [["♪ It's cold black water, wind and rain and foam.", 1], ["♪ Let go the oars, you're home.", 2.4]] },
} satisfies Record<string, Line>;
export default LINES;
