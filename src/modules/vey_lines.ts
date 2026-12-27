// What Lucan Vey says while you play. One text per take: it is what is said and it is the subtitle.
//
// Every line answers something that has just happened, and he always wants something by it: that you go on, that the
// audience loves him, that you believe he cares. He never explains the show, the rules or the story, and nobody in the
// game ever talks like a guide to it. He is warm, he flatters, and now and then the warmth slips for half a sentence.
// Recorded by src/scripts/audio/act-vey.py, which reads this file: keep it plain JSON after "export default".
// `weeks` are said once, at the start of that wave. Nothing before 44 may give Juno's death away, or say you may stop.
export default {
  "start": ["There you are. Don't look at the cameras. Just be you.", "Big breath. They love you already."],
  "wave": [
    "Ready? Of course you are. You're always ready.",
    "Quiet, everybody, quiet. Watch this one.",
    "Off you go, darling. Make it look easy.",
    "Same again, please. Only closer to the cameras this time.",
    "You look tired. Don't worry, it looks wonderful from here.",
    "Between you and me, I only watch when it's you.",
    "I moved my dinner for this. Don't you dare be quick.",
    "I told them all, never bet against my favourite."],
  "weeks": {
    "2": "And here they are again! Didn't I say they'd be back?",
    "5": "I had a bet with the sound man about you. I have never been so pleased to lose.",
    "13": "My wife says you're all she talks about. Look up and smile for her.",
    "26": "Halfway, darling! I can't promise it gets easier, but I'll be right here.",
    "34": "Don't you worry about anything out here. You just think about you.",
    "37": "You look lovely tonight. No reason. I just thought somebody should tell you.",
    "41": "Chin up. Big smile. Do it for her.",
    "45": "About last week. We all feel terrible. Now, shall we?",
    "47": "I say this to everybody, but I have grown very fond of you.",
    "49": "Don't you dare fall over now. I've ordered a cake.",
    "52": "Whatever happens tonight, darling, you made me look wonderful." },
  "clear": [
    "Oh, that was beautiful. Stay there. Let them look at you.",
    "On your feet, everybody! Come on, they've earned it!",
    "I'm not crying. Somebody get me a tissue. A clean one.",
    "Do you hear that? That's all for you.",
    "See? And you were worried. I was never worried.",
    "Perfect. Could you do that every week for me?",
    "My heart. Honestly, my heart. Right, are we in the adverts?"],
  "low": [
    "Oh no. No, no, no. Camera two, get in close.",
    "You're hurt. Oh, I can't look. Are we getting this?",
    "Stay with me. Please. Just until the break.",
    "That looks sore. You're so brave. Keep going.",
    "Don't you leave me, darling. Not in front of everybody."],
  "streak": [
    "Oh, look at you. Look at you.",
    "Again. Do that again.",
    "Slow down, I can't clap that fast.",
    "That's my star. That's my star.",
    "Did you see their faces? Oh, you're a natural."],
  "relay": ["Stay there. Right there. Oh, this is good.", "Nearly. Nearly. Hold on for me.", "Don't you move. You look marvellous in that light."],
  "hiding": [
    "Where have you gone? I'm looking at a lovely picture of a wall.",
    "Don't be shy. Come out where we can see you.",
    "I know you're frightened. Be frightened over there, by the lights."],
  "plea": [
    "No, no. Pick the gun up. You're doing so well.",
    "What are you doing? Don't stop now. Everybody's watching.",
    "Please don't do this to me. Not live. Pick it up, and we'll say no more about it."],
  "plea_late": ["I know. I know you're upset. Pick it up, darling. Do it for her."],
  "slow": ["How do you do that? Don't tell me. Do it again.", "Oh, that's clever. Everybody saw that, yes?"],
  "pack": ["Ooh, that's nice. Hold it up. Let them see it.", "That suits you. Go on, go and use it.", "Another one? You do spoil us."],
  "dark": {
    "10": "Nobody panic. We've lost the lights. We have not lost our star.",
    "20": "Did you like that? The lights were my idea.",
    "30": "Was that real? That was real! Nobody touch anything. Keep filming!",
    "40": "Oh, they're all around you. Don't tell me where. I want to be surprised.",
    "50": "You broke my lights. I'm not cross. Do you know how good that looked?" },
  "grid": ["Lights! Thank you. And there's that face. Oh, I missed that face.", "And we're back! Tell me you kept filming. Tell me somebody kept filming."],
  "back": ["There you are. I kept your place.", "Don't do that to me. I thought you'd gone."],
  "again": ["You came back. I knew you would.", "I told them. I said, give it a minute, they'll be back."],
  "death": [
    "Oh, no. Oh, that's broken my heart. Same time next week, everybody.",
    "No. No, not that one. I liked that one.",
    "Give them a big hand. Come on, louder than that. Now, who's next?",
    "Oh, what a shame. They were so close. Well, not that close.",
    "I'm so sorry, darling. You were wonderful. Can someone clear the floor?"]
}
