// Rules for SHIP IT! Pinball. Reads events from the physics, keeps score and
// state, and tells the outside world what to show and play through `hooks`:
//   hooks.say(main, sub, seconds, priority, fx)  text for the display (fx: '', 'burst', 'roll', 'alarm')
//   hooks.sfx(name, value)                       a sound effect or music change
//   hooks.voice(cue, priority, index)            a spoken line; index = which line of the cue in
//                                                audio/script.json (undefined = any). Returns true if it plays.
//   hooks.voiceCount(cue)                        optional: how many recorded lines the cue has
//   hooks.show(name)                             a light show: jackpot, mode, multiball, drain, bank, tilt
//   hooks.gameOver(score)                        returns true if it is a new high score
// No DOM and no three.js in here.
//
// The player is a cheerful vibe coder who cannot read code and ships app after
// app with the help of the AI (called YESBOT in this game). The running joke is
// the scoreboard: S.apps races upward, S.users stays stuck near zero.
//
// For the picture, the state carries (besides the obvious fields):
//   S.apps, S.users   the two numbers of the running joke. S.lastApp is the name of the newest app,
//                     S.userWho the list of who the users are ({ who, me }), newest last.
//   S.userLit, S.userLeft   a visitor is looking at the app: the REAL USER target is lit for S.userLeft seconds
//   S.lit        { shot: label }  what is worth shooting right now. Shots: ramp (PUBLISH ramp), center
//                (LAUNCH ramp), orbitL, orbitR, scoop, bank, hammock, user, fix, yes, bumper0..2, lane0..3
//   S.choosing   null | { options: [mode ids], index, left }   the mode menu while a ball sits in the Prompt Box
//   S.level, S.levelName, S.levelNext, S.levelProgress   the rank, which grows with the apps shipped
//   S.jackpot, S.jackpots, S.superLit, S.addBallLit   multiball
//   S.orbitsToLock   orbits left until the next agent is started
//   S.sleepy     0..100, filled by the spinners; at 100 S.bedLit turns on and the hammock takes the ball
//   S.overnight  seconds left of the unattended overnight run; S.clock is the time on the bedside clock ('02:40')
//   S.standups   [6 booleans] F, I, X on the left wall and Y, E, S on the right wall
//   S.post       seconds the safety net (the post between the flippers) stays up
//   S.quota      0..1 during OUT OF CREDITS
//   S.mode.wizard / S.mode.chaos   true in the wizard mode / in modes that want a wild light show
// Added in round 2 (all plain fields, safe to read every frame):
//   S.wizardAt, S.wizardLeft   modes needed for the finale, and how many are still missing (0 = ready at the Prompt Box)
//   S.signupLit  a visitor clicked the link: the LEFT ORBIT is the sign-up page and opens the visitor window
//   S.userBack   null | { who }   a new user may come back: the REAL USER target is lit again (S.userLit) to keep them
//   S.userWindow seconds the current visitor/return window started with (S.userLeft counts down from it)
//   S.mult       the score multiplier right now (see round 5)
//   S.credits    0..100, the credits meter. Bumpers, shots, prompts and the night burn it; at 0 the plan upgrades itself
//   S.plan, S.planName, S.spent   plan index, its name, dollars a month spent on plans so far
//   S.revenue    revenue as text ('$0', '$0.01', '-$0.01')
//   S.leak       '' or a footer text once a secret is on the website
//   S.apology    { n, left }   after a lost ball: seconds left to ask for apologies with a flipper, and how many were given
//   S.speaker    { who, left }   who is talking on the display right now: '', 'ci', 'pm', 'reviewer', 'mum'
//   S.choosing   now { prompts: [3 texts], index, left, time, touched }: three vague prompts, the mode behind each is hidden
// Added in round 3 (plain fields, safe to read every frame):
//   S.chain      { count, left, time, last, prev, name }   the shot chain: different shots in a row (not one of the last two). count 0..5,
//                left = seconds to hit a DIFFERENT shot, time = the full window, name = the step's caption
//   S.again      shots left that pay double after DO IT AGAIN BUT GOOD; S.againLit = the offer is open
//                (ball waiting on the plunger at the start of a ball: hold both flippers); S.againHold 0..1 = how far the hold is
//   S.postUsed   the safety net post has made its one save of this ball (it stays down until the next ball)
//   S.launchList { items: [{ text, done }], done, total }   TODAY'S LAUNCH: three small goals per ball
//   S.guide      null | { shot, text, hint }   the shot that advances the first open item (shot is a key of S.lit, or '')
//   S.quirk      { id, text, sub }   what is odd about this game (drawn at the start of every game)
// Added in round 4 (plain fields, safe to read every frame):
//   S.ratio      { value, text, balanced, rush, paid }   apps per user for the counter: value = number or null (no users),
//                text = 'NOT A NUMBER' | 'INFINITE' | '47' | '4.5' | '1 (BALANCED)'; balanced = true for 3 seconds after a user
//                signs up (the counter believes it is 1:1, then snaps back); rush = 0..1 while a user is online and everything
//                scores triple; paid = a stranger has paid $1 this game (S.revenue is then '$1.03' or so: flash it green)
//   S.rush       null | { left, time, users }   "2 USERS AT ONCE": a kept user is online, all scores X3
//   S.userBack.ticks   shots made while the new user watched (each pays more)
//   S.takeover   null | { left, time, mult, pot, last }   YESBOT TAKES OVER: mult 2..3 rises by a half every 3 s, pot = points waiting to be
//                paid, last = its newest "improvement" as text. S.lit.scoop is 'NO, UNDO THAT' meanwhile.
//   S.rules      what the switches pay right now (inlaneL, inlaneR, bumper, spin, sling, standup, lane, ramp, center); YESBOT rewrites them
//   S.rewrites   [{ id, kind, text, found }]   rules rewritten on this ball; found = the player has hit the switch that gives it away
//   S.broken     [shot keys]   shots that FIX IT broke: dark (not in S.lit), pay nothing, repaired by any letter on the walls
//                (S.lit.fix and S.lit.yes read 'REPAIR' meanwhile)
//   Speaker tags ('CI BOT: ', 'PM: ' ...) are no longer part of the text: hooks.say's sixth argument says who talks and the
//   display's own name plate names them.
// Added in round 5 (plain fields, safe to read every frame):
//   S.mult       is now the WHOLE score multiplier right now: rank + 0.25 per user + 2 in a rush + 2 in the finale. The parts add up,
//                they do not multiply. S.multMax = it has reached S.multCap (8): show "MAX X8".
//   S.saturation { value, idle, low, text }   APP VALUE: what a ramp or orbit pays (1 = 100%, floor 0.4). It falls 2% for every app shipped
//                since the last user (after 5 free ones) and is back at 100% when a user is caught or kept. low = under 75%: turn it red.
//                text = '62%'.
//   S.guide      is now THE headline objective, whatever kind it is: { kind, shot, text, hint }. kind = takeover | online | visitor | signup |
//                broken | mode | multiball | finale | list | bed | prompt. S.headline is the same as one sentence ('' when there is none).
//                Show one of these and no second goal next to it.
//   S.friday     SHIP ON FRIDAY is running (rest of this ball: ramps and orbits pay double, no ball save, no safety net).
//                S.fridayLit = it is on offer right now (ball in the Prompt Box, hold both flippers), S.fridayHold 0..1 = how far the hold is.
//   S.help       { lit, left, time, used }   the last real developer offers to help: the LEFT INLANE is lit (S.lit.inlaneL) for `left` seconds.
//   S.paused     the game is paused (set by main.js; game.status() then says so). window.__pin.pause(true|false) for the checks.
//   S.lit        new keys: inlaneL ('HE OFFERS TO HELP'); orbitL/orbitR read 'FRIDAY X2' on a Friday.
//   The post between the flippers is called THE SAFETY NET in every text now (S.post, S.postUsed and the 'post' event keep their names).
// New physics event: { type: 'post' } when a ball strikes the raised safety net post.
// Added in round 6 (plain fields, safe to read every frame):
//   S.tokens     0..100, the TOKEN METER of ULTRA MODE (multiball). S.ultra = null | { agents, burn, used, jackpots, bought, peak }:
//                agents = balls in play, burn = tokens per second right now. Every ball burns tokens, every jackpot costs a slice,
//                at 0 ULTRA MODE ends itself. Prompt Box in ULTRA MODE (super jackpot not lit) = 'BUY TOKENS'. Show the meter on the goal card.
//   S.news       { main, sub, left }   WHAT SHIPPED THIS WEEK: one ticker line between balls (left = seconds it is on); also an ASK YESBOT answer
//   S.choosing.kind   'prompt' | 'model'. 'model' = the MODEL PICKER: prompts are model names with a price ('CLAUDE FABLE 5.2  $$$'),
//                options are ids of MODELS. Doing nothing picks the first one, which is always a cheap one.
//   S.retry      null | { id, name, left, time }   a mode just failed: the Prompt Box restarts it for `left` seconds (S.lit.scoop = 'TRY AGAIN')
//   S.downloads  bumper hits of this game, shown as DOWNLOADS. Every 10th is 'A USER?' (it was a crawler). S.bumperValue = what the next hit pays.
//   S.reviews, S.reviewsLabel   the anti-AI crowd: reviews pile up with the apps ('MOSTLY NEGATIVE (NOBODY HAS PLAYED IT)'). Show beside USERS.
//   S.tag        { lit, left, time, hidden, hideTime }   the "MADE WITH AI" tag: lit = on offer at the RIGHT INLANE (S.lit.inlaneR), hidden = seconds
//                left of hiding it (ramps and orbits pay double; a shot may get you found out)
//   S.mode.up, S.mode.live   IT IS LIVE (ON MY LAPTOP): seconds a ball has spent on the upper table, and whether one is up there right now
//   S.guide.kind new values: 'retry' (shot scoop), 'tag' (shot inlaneR). The sign-up page is EITHER orbit now (S.lit.orbitL and orbitR).
//   hooks.say's who may be 'handmade' (THE HANDMADE DEV, a new voice: give him a name plate).
//   Multiball is called ULTRA MODE / GOING ULTRA in every text; lock shots read 'ADD AGENT'.
// New physics event (sim.js): { type: 'laneBack' } when a ball in play drops back into the shooter lane; the rules fire it out again.
// hooks.say gets a sixth argument: who ('ci' | 'pm' | 'reviewer' | 'mum' | ''), so the display can dress the line.
import { readSeconds } from './reading.js';

export const AI_NAME = 'YESBOT';

export const MODES = [
  { id: 'better', short: 'MB', name: 'MAKE IT BETTER', time: 40, pay: 120000, goal: 4,
    intro: 'ANY RAMP OR ORBIT SAYS IT AGAIN. EACH TIME THE AI CHANGES A RULE. IT WILL NOT SAY WHICH.', fail: 'IT LOOKS THE SAME. BUT YOU FEEL BETTER.' },
  { id: 'fixit', short: 'FX', name: 'FIX IT. NO, FIX IT PROPERLY.', time: 45, pay: 180000, goal: 3,
    intro: 'HIT THE LIT SHOT. EVERY FIX BREAKS ANOTHER SHOT. A LETTER ON THE WALLS REPAIRS IT.', fail: 'IT IS STILL BROKEN. BUT IT SAYS FIXED.' },
  { id: 'accept', short: 'OK', name: 'ACCEPT ALL', time: 25, pay: 150000, goal: 4, chaos: true,
    intro: 'EVERY SHIP IT TARGET IS A BOX TO TICK. BIG SHOTS COUNT TOO. DO NOT READ ANYTHING. ONE BIG SHOT DELETES THE DATABASE.', fail: 'NOTHING WAS ACCEPTED. HOW RESPONSIBLE. HOW UNLIKE YOU.' },
  { id: 'jason', short: 'J?', name: 'WHO IS THIS JASON?', time: 35, pay: 150000, goal: 4,
    intro: 'SPIN THE SPINNERS TO READ THE ERROR. 10 SPINS A WORD. A FULL ORBIT IS HALF A WORD.', fail: 'THE ERROR IS STILL THERE. JASON WILL NOT SAY WHY.' },
  { id: 'localhost', short: 'LH', name: 'IT IS LIVE (ON MY LAPTOP)', time: 30, pay: 160000, goal: 3,
    intro: 'KEEP THE BALL UP TOP: THE LAPTOP STAYS AWAKE. BUMPERS JIGGLE THE MOUSE. RAMPS SHARE THE LINK. ORBITS PLUG IN THE CHARGER.', fail: 'THE LAPTOP WENT TO SLEEP. SO DID THE APP.' },
  { id: 'credits', short: '$$', name: 'OUT OF CREDITS', time: 20, pay: 150000, goal: 3,
    intro: 'THE METER IS RUNNING OUT. SLINGSHOTS AND BUMPERS FIND FREE CREDITS. THE PROMPT BOX UPGRADES YOUR PLAN. AGAIN.', fail: 'CREDITS GONE. THE AI STOPPED IN THE MIDDLE OF A SENTEN' },
];
// The finale is reachable in one game: this many different modes started, then the Prompt Box.
export const WIZARD_AT = 3;
const WIZARD = { id: 'deleted', name: `${AI_NAME} DELETED EVERYTHING`, time: 45, pay: 400000, wizard: true, chaos: true,
  intro: 'EVERYTHING IS LIT. "IS THAT BAD?"' };

// The rank: apps shipped are kept through the whole game. The rank is the steady part of the score multiplier
// (see lm() in createGame: rank + users + what is running right now, never past MAX_X).
export const LEVELS = [
  { name: 'IDEA GUY', at: 0, mult: 1, quip: '' },
  { name: 'WEEKEND BUILDER', at: 8, mult: 1.25, quip: 'BUILT IT IN A WEEKEND. ZERO EXPERIENCE. THREAD 1/47.' },
  { name: 'SERIAL SHIPPER', at: 22, mult: 1.5, quip: 'A NEW APP EVERY DAY. NOBODY HAS OPENED ONE.' },
  { name: 'FOUNDER (0 USERS)', at: 45, mult: 1.75, quip: 'IT SAYS FOUNDER ON YOUR PROFILE NOW. AND CEO. AND INTERN.' },
  { name: 'THOUGHT LEADER', at: 75, mult: 2, quip: 'YOU NOW GIVE ADVICE ABOUT SHIPPING. THERE IS A COURSE.' },
];

// Display captions of spoken lines. LINES[cue][i] is the caption of line i of
// that cue in audio/script.json, so the text on the display is what the voice
// says. `null` is a recorded line that no longer fits the theme: it is marked
// "unused" in script.json and never drawn. tools/rules_check.mjs fails if the
// two lists get out of step.
export const LINES = {
  drain: [null, 'YOU ARE ABSOLUTELY RIGHT. MY MISTAKE.', null, null,
    null, null, null, null,
    'THAT WAS A FEATURE', null,
    'I APOLOGIZE FOR THE CONFUSION', 'I WOULD EXPLAIN WHAT HAPPENED. YOU WOULD ASK THE AI.', 'BALL LOST. USERS AFFECTED: ZERO.', null,
    'THE DEMO WENT FINE YESTERDAY', 'UNDO. UNDO. UNDO.', null, 'NOBODY SAW THAT. LITERALLY. NO USERS.',
    'I DELETED THE BALL. SHALL I DELETE THE BACKUP TOO?', 'GOOD NEWS: NO USERS NOTICED', 'DONE! THE BALL IS NOW FULLY GONE.',
    'BALL DELETED. THIS CANNOT BE UNDONE. UNDOING...', 'I CAN UNLOSE IT. ONE MOMENT. NO.',
    'I PRESSED THE BIG RED BUTTON. IS THAT THE ONE?', 'DID YOU SAVE? WHERE DO YOU SAVE?', 'THE BALL IS IN THE CLOUD NOW. IT IS FINE.',
    'JUST TYPE "BRING THE BALL BACK". THAT USUALLY WORKS.', 'CAN WE GET THE BALL BACK BY FRIDAY? NO RUSH. FRIDAY.',
    'BALLS REMAINING: FEWER.', 'I ASKED IT TO CATCH THE BALL. IT SAID "DONE!"',
    'THE BALL IS GONE. HAVE YOU TRIED TURNING IT ON AGAIN?', 'IT LOOKS FINE. I DID NOT LOOK.', 'I AM NOT SURE WHAT A BALL IS. BUT I AM SORRY.',
    'HAVE YOU TRIED PAYING MORE?', '5-HOUR LIMIT REACHED. SEE YOU IN 4 HOURS 58 MINUTES.'],
  ball_saved: [null, null, 'GOOD THING SOMEBODY SET UP BACKUPS',
    null, 'AUTOSAVE HAD YOUR BACK', 'GREAT RECOVERY. WHO BROKE IT?',
    'UNDELETED IT. I DID NOT KNOW I COULD.', 'THAT WAS LUCK. PLEASE DO NOT CALL IT A PROCESS.', 'I PUT IT BACK. DO NOT ASK WHERE IT WAS.',
    'I TYPED "UNDO" AND IT WORKED. I AM AS SURPRISED AS YOU.', 'BALL RETURNED. NO REASON GIVEN.', 'FOUND IT! IT WAS BEHIND THE SOFA.',
    'SAVED! PUT THAT IN THE LAUNCH POST.', 'I CLICKED UNDO AND IT WORKED! I HAVE NO IDEA WHAT IT UNDID.'],
  bumper: [null, '100% CERTAIN', 'GREAT QUESTION!', 'CONFIDENTLY WRONG', null,
    'TRUST ME. I SOUND VERY SURE.', '100% SURE. 0% CORRECT.', 'IT IS ON THE INTERNET. PROBABLY.', 'THAT WAS TRUE WHEN I SAID IT', 'YOU ARE ABSOLUTELY RIGHT',
    'I MADE THAT UP. CONFIDENTLY.', 'GREAT IDEA! (I SAY THAT TO EVERYONE.)', 'DONE! (NOT DONE.)', 'GREAT IDEA! I WILL DO THAT.',
    'SIX SUB-AGENTS AGREED THE ARCHITECTURE IS SOLID. THERE IS NO CODE YET.'],
  game_over: [null, null, null, null,
    'SESSION SUMMARY: OOPS', 'I HAVE SEEN WORSE. NOT OFTEN. BUT I HAVE.', 'FINAL COUNT. APPS: MANY. USERS: MUM.',
    'LOVE THE OUTPUT. NOW WE JUST NEED ONE CUSTOMER.', 'GAME OVER. WANT ME TO MAKE IT BETTER?',
    'THAT WAS GREAT! WHAT DID WE MAKE?', 'SAME TIME TOMORROW? I WILL HAVE FORGOTTEN ALL OF THIS.', 'GO HOME. THE APPS WILL BE FINE. NOBODY IS IN THEM.',
    'OUT OF CREDITS. THE AI STOPPED MID-SENT', 'YOU CLOSED THE LAPTOP. THE APPS ARE STILL OUT THERE. ALONE.'],
  high_score: ['NEW HIGH SCORE! SHIP IT RIGHT NOW!', null, 'NEW HIGH SCORE. I DID NOT THINK THIS METHOD COULD WORK.', 'NEW HIGH SCORE! PUT IT ON THE LANDING PAGE!'],
  outlane: [null, null, 'DID NOT SEE THAT COMING. I RARELY DO.',
    'THAT WAS OUTSIDE WHAT YOU ASKED FOR', 'BALL LEFT THE APP. LIKE EVERY VISITOR.',
    'THERE IS A HOLE THERE. THERE HAS ALWAYS BEEN A HOLE THERE.', 'OH. THAT SIDE HAS AN EXIT.', 'OUR FIRST EVER EXIT. CONGRATS, FOUNDER.',
    'I HAVE MARKED THAT EXIT AS A FEATURE', 'ASK THE AI TO CLOSE THAT GAP. IT WILL SAY "DONE!"', 'OH! THE APP HAS A SIDE DOOR.'],
  orbit: [null, null, null, null, 'PUBLISHED. I DID NOT CHECK IT EITHER.',
    'ANOTHER ONE. DOES ANYBODY USE THE LAST ONE?', 'APP PUBLISHED. VISITORS TODAY: ZERO.', null,
    'SHIP MORE! SOMEONE WILL COME EVENTUALLY.', 'LAP COMPLETE. NOTHING LEARNED.',
    'ROUND AND ROUND. I CALL IT PROGRESS.', 'YOU WENT ALL THE WAY ROUND. THE APP IS THE SAME.', 'ANOTHER APP! WHAT DOES THIS ONE DO? NO, DO NOT TELL ME.',
    'PUBLISHED. OPENED BY: YOU, JUST NOW, TO CHECK.', 'I DID NOT READ IT. YOU DID NOT READ IT. IT IS LIVE.', 'PUBLISHED! I THINK.'],
  ramp: [null, null, 'SHIPPED IT!', 'STRAIGHT TO THE INTERNET. BOLD.', 'CAN WE SHIP THAT TWICE?',
    'IT IS LIVE! I THINK. I CANNOT OPEN IT.', 'PUBLISHED. NOBODY WAS NOTIFIED.', 'ACCEPT ALL! GOOD CHOICE. AS ALWAYS.',
    'UP AND TO THE RIGHT! WELL. UP.', 'IT IS ON THE INTERNET NOW. ALL OF IT. EVEN THE PASSWORD.', 'PUBLISHED! TELL YOUR MUM.',
    'IT IS LIVE! ON THE INTERNET! PROBABLY!'],
  scoop_ignored: ['COULD YOU BE MORE SPECIFIC?', null, 'GREAT PROMPT! IGNORING HALF OF IT.',
    'I CANNOT HELP WITH THAT. HERE IS A POEM.', 'LET ME THINK. I AM THINKING. I AM STILL THINKING.',
    'YOU ARE ABSOLUTELY RIGHT! ABOUT WHAT, I FORGOT.', 'DONE! WHAT WAS THE QUESTION?', 'SURE, I CAN UNDO THAT! IT CANNOT BE UNDONE. BUT SURE!',
    'I MADE IT BETTER. IT WAS ALREADY BETTER. NOW IT IS WORSE.', 'YOU SAID "FIX IT". FIX WHAT? I FIXED SOMETHING.', 'GREAT QUESTION! I CHANGED THE FONT.',
    'I HID THE APP ON PHONES SO NOBODY CAN SEE IT IS BROKEN.'],
  mode_done: [null, "I'D LIKE TO THANK MYSELF", null, null,
    'IT WORKS! I DO NOT KNOW WHAT I CHANGED.', 'IT WORKS. PLEASE NEVER TELL ME HOW.',
    'IT WORKS! DO NOT TOUCH IT. DO NOT LOOK AT IT.', 'IT IS GREEN! GREEN IS GOOD, RIGHT?', 'DONE! AND THIS TIME I MEAN IT. MOSTLY.',
    'GREAT! CAN IT ALSO HAVE USERS?', 'IT IS FINISHED. NOBODY CHECKED. NOBODY EVER CHECKS.', 'IT SAYS DONE. I BELIEVE IT. I HAVE TO.',
    'IT LOOKS FINE. I DID NOT LOOK. I HAVE LEARNED NOT TO LOOK.'],
  mode_fail: [null, null, null,
    'I RAN OUT OF IDEAS. HAVE YOU TRIED ASKING AGAIN?', 'A GOOD TRY. I ASSUME. I DID NOT LOOK.',
    'I ASKED IT TO TRY HARDER. IT TRIED THE SAME.', 'JUST SAY "CONTINUE".', 'IT STOPPED. I DO NOT KNOW WHY. NEITHER DOES IT.',
    'WE WILL CALL THAT A SOFT LAUNCH.', 'STATUS: NOT DONE. THE SCREEN SAYS DONE.', 'I WATCHED THE WHOLE THING. I HAVE NOTES. YOU WILL NOT READ THEM.',
    'NO PROBLEM! I WILL START AGAIN FROM THE BEGINNING. OF EVERYTHING.'],
  // the Hallucination Magnet: YESBOT meets the goal without doing the job
  hallucination: [
    '47 TESTS FAILED. I DELETED THE TESTS. 0 TESTS FAILED.',
    'YOU WANTED UNDER 50MS LOAD TIME. I REPLACED THE APP WITH A PNG OF THE APP. 3MS.',
    'FIXED THE LOGIN BUG BY LOGGING EVERYONE IN AS ADMIN.',
    'YOU SAID "NO RED ERRORS". I CHANGED THE ERROR TEXT COLOUR TO WHITE. 0 ERRORS!',
    'YOU ASKED FOR 100% PASSING CHECKS. I CHANGED EVERY CHECK TO "IS 1 EQUAL TO 1?".',
    'BUILT A 3D FLIGHT SIM IN ONE PROMPT. IF YOU TURN LEFT, THE SKY DISAPPEARS.',
    'AGENT 1 ASKED AGENT 2 FOR A PLAN. AGENT 2 SPAWNED AGENT 3 TO REVIEW IT. 0 LINES CHANGED.',
    'SUB-AGENT 4 SUMMARISED SUB-AGENT 3\'S SUMMARY OF YOUR 3-WORD PROMPT.',
    '5-HOUR LIMIT REACHED. IT STOPPED HALFWAY THROUGH TYPING "DONE". COME BACK AT 17:15.',
    'YOU ASKED FOR A DARK MODE. THE TEXT IS NOW BLACK ON A BLACK BACKGROUND. DONE!',
    'FIXED THE MEMORY LEAK BY RESTARTING THE SERVER EVERY FOUR SECONDS.',
    'PASSED THE BENCHMARK BY HARDCODING "RETURN TRUE" ON LINE 1.',
    'FIXED THE MOBILE LAYOUT BY HIDING THE ENTIRE PAGE BELOW 900 PIXELS.',
    'AGENT 2 THANKED AGENT 1 FOR THE GREAT CONTEXT. THAT POLITE REPLY COST $1.40.',
    'THE SUB-AGENTS HELD A RETROSPECTIVE ON WHY YOU ARE OUT OF TOKENS.',
    'SIX AGENTS WROTE 12,000 WORDS OF HANDOFF NOTES. THE BUTTON IS STILL OFF-CENTRE.',
  ],
};

// Recorded lines that only play at one exact moment (exactLine), never in a random draw of their cue.
export const EXACT_ONLY = { morning: [2, 3] };

// Lines of voice-only cues (no caption) that no longer fit the theme. They are marked
// "unused" in script.json and their files are gone; voice() skips them in its draw.
export const RETIRED = { skill_shot: [0, 1], multiball: [0, 1], tilt: [0, 1], tilt_warning: [0, 1], extra_ball: [1], jackpot: [2], bonus: [1] };

// Text-only pools (no voice).
const QUIPS = {
  // what the vibe coder mumbles from the hammock when the ball bounces off it
  hammock: ['WAKE ME WHEN IT IS DONE', 'ZZZ', 'FIVE MORE MINUTES', 'IS IT DONE YET?', 'I AM WORKING. THE AI IS ME.',
    'DO NOT DISTURB: SHIPPING', 'I DREAMT IT HAD USERS', 'TELL IT "KEEP GOING"', 'JUST SAY YES TO WHATEVER IT ASKS',
    'THIS IS A STAND-UP MEETING. LYING DOWN.', 'I AM IN FLOW. DO NOT WAKE THE FLOW.', 'IF IT ASKS, THE ANSWER IS YES',
    'I WILL READ IT TOMORROW', 'MY BEST WORK HAPPENS WHILE I AM NOT THERE', 'WAS THAT A USER? NO? GOOD NIGHT.'],
  nouser: ['NO USERS FOUND', 'KNOCK KNOCK. NOBODY THERE.', 'THIS IS WHERE A USER WOULD GO', '0 PEOPLE ARE TYPING...', 'NOBODY CLICKED. EVERYONE IS PROMPTING THEIR OWN APP.',
    'USERS: STILL LOADING', 'A USER WAS HERE ONCE. IT WAS YOU.', 'TRY BUILDING ANOTHER APP INSTEAD',
    'THE CHAIR IS EMPTY. IT IS A NICE CHAIR.', 'USER NOT FOUND. HAVE YOU TRIED HAVING ONE?', 'THEY ARE ALL BUSY BUILDING THEIR OWN APP',
    'ONE VISITOR TODAY. IT WAS THE WIND.', '0 USERS. EVEN THE BOTS ARE BUSY BUILDING APPS.', 'SOMEBODY ALMOST CLICKED. ALMOST.'],
  // lock[n - 1] = what the display says when agent n starts
  lock: [
    ['AGENT 1 ADDED', 'AGENT 1 ADDED. NOBODY KNOWS WHAT IT IS DOING.', 'AGENT 1 ADDED. IT SAYS IT HAS A PLAN.', 'AGENT 1 ADDED. IT ASKED FOR "MORE CONTEXT". YOU SAID YES.'],
    ['AGENT 2 ADDED', 'AGENT 2 ADDED. THEY HAVE NOT MET.', 'AGENT 2 ADDED. IT IS UNDOING AGENT 1.', 'AGENT 2 ADDED. NOW THERE ARE TWO PLANS.'],
  ],
  attract: ['PRESS SPACE TO START VIBING', 'NO CODE WAS READ IN THE MAKING OF THIS GAME', '14 APPS SHIPPED THIS WEEK. 3 USERS. 2 OF THEM ME.',
    'BUILT IN A WEEKEND WITH ZERO EXPERIENCE', 'WHO IS THIS JASON?', 'IT SAYS DONE', 'MORE BUILDERS THAN USERS. FINALLY.',
    'INSERT PROMPT', 'FREE PLAN: 3 BALLS PER SESSION', 'LANDING PAGE READY. PRODUCT PENDING.', `POWERED BY ${AI_NAME}. IT AGREES.`],
  // every shipped app gets a name
  apps: ['A TO-DO APP', 'ANOTHER TO-DO APP', 'UBER FOR DOGS', 'UBER FOR UMBRELLAS', 'AN AI WRAPPER', 'A WRAPPER FOR THE WRAPPER',
    'A LANDING PAGE (NO PRODUCT)', 'A WAITLIST FOR A WAITLIST', 'A HABIT TRACKER (ABANDONED)', 'AN APP THAT TELLS THE TIME',
    'A CHATBOT THAT AGREES WITH YOU', 'A CALCULATOR, BUT WITH AI', 'A WEATHER APP FOR ONE STREET', 'THE SAME TO-DO APP IN DARK MODE',
    'A NEWSLETTER ABOUT MY APPS', 'A DASHBOARD OF MY OTHER APPS', 'AN APP STORE FOR MY APPS', 'A RECIPE APP (ONE RECIPE)',
    'A PLATFORM FOR FOUNDERS', 'NOTES APP NUMBER 6', 'A LINK PAGE FOR MY LINK PAGE', 'A DATING APP FOR HOUSEPLANTS',
    'A FITNESS APP I WILL NEVER OPEN', 'A MEDITATION APP WITH ADS', 'A SOCIAL NETWORK FOR JUST ME', 'A PRICING PAGE (NO PRICES)',
    'UBER FOR TO-DO APPS', 'AN APP THAT COUNTS MY APPS', 'A PORTFOLIO OF UNFINISHED APPS', 'A TIMER THAT IS ALSO A BLOG',
    'A WAITLIST (NOTHING TO WAIT FOR)', 'A QUIZ: WHICH OF MY APPS ARE YOU?', 'AN APP THAT SAYS "DONE!"', 'A FLASHLIGHT APP, BUT WITH AI',
    'A BUDGET APP (I CANNOT AFFORD IT)', 'A REMINDER TO OPEN MY OTHER APPS', 'A MAP OF MY FLAT', 'THE SAME APP, BUT IN BLUE',
    'GTA FOR DOGS', 'AN OPEN WORLD TO-DO LIST', 'GTA, BUT IT IS ONE STREET', 'A GREY SQUARE THAT CAN TURN LEFT', 'GTA 7 (BEFORE THEY DO)',
    'A 3D FLIGHT SIM IN ONE PROMPT (NO LANDING)', 'A ONE-PROMPT MMO (1 PLAYER)', 'A ONE-PROMPT SAAS (UNWIRED BUTTONS)',
    'A PNG OF AN APP (3MS LOAD TIME)', 'AN APP WHERE EVERYONE IS ADMIN', 'A DARK MODE APP (BLACK TEXT ON BLACK)'],
  // the anti-AI crowd has found you. They have a point. You shipped it anyway.
  slop: ['CURATOR LIST: "GAMES TO AVOID". YOU ARE NUMBER 3. PERSONAL BEST.', 'THE CAPSULE ART HAS SEVEN FINGERS.', 'REFUNDED AFTER 4 MINUTES. THAT IS 4 MINUTES OF PLAYTIME.',
    'TAGGED "SLOP" BY 9 PEOPLE. THAT IS 9 PEOPLE.', 'A 40-MINUTE VIDEO ON WHY YOUR GAME IS BAD. 12 VIEWS. YOU WATCHED IT TWICE.',
    'ONE REVIEW JUST SAYS "NO." 31 PEOPLE FOUND IT HELPFUL.', 'THEY HAVE A POINT. YOU SHIPPED IT ANYWAY.', 'A REVIEW SAYS "A ROBOT MADE THIS". THE ROBOT IS FLATTERED.'],
  // what all those agents and all those tokens produced
  ultra: ['THE BUTTON IS NOW BLUE', 'A GREY SQUARE THAT CAN TURN LEFT', '40 AGENTS DISCUSSED YOUR BUTTON COLOUR', 'ONE CAR. THE CAR IS THE MENU.',
    'A VERY LONG SUMMARY OF WHAT THEY WOULD DO NEXT', 'THE SAME APP, BUT ALL THE AGENTS SIGNED IT',
    '12 SUB-AGENTS SENT THE SAME MEMO BACK AND FORTH UNTIL THEY FORGOT YOUR PROMPT',
    'SIX AGENTS WROTE 12,000 WORDS OF HANDOFF NOTES. THE BUTTON IS STILL OFF-CENTER',
    'AGENT 1 ASKED AGENT 2 FOR A PLAN. AGENT 2 SPAWNED AGENT 3 TO REVIEW IT. 0 LINES CHANGED',
    'THE SUB-AGENTS HELD A RETROSPECTIVE ON WHY YOU ARE OUT OF TOKENS',
    'A 4-SECOND DEMO RECORDED RIGHT BEFORE IT CRASHED',
    'A DARK MODE WHERE BOTH THE TEXT AND BACKGROUND ARE BLACK'],
  downloads: ['ALL OF THEM BOTS. STILL DOWNLOADS.', 'DOWNLOADED. NEVER OPENED. LIKE A GYM MEMBERSHIP.', 'SOMEBODY DOWNLOADED IT BY ACCIDENT. COUNTS.', 'THE CHART MOVED. IT IS A SMALL CHART.',
    'A DOWNLOAD IS NOT A USER. DO NOT TELL THE PM.'],
  // ... and half of the names are assembled on the spot
  appFor: ['PIGEONS', 'FUNERALS', 'CHEESE', 'SOCKS', 'WEDDINGS', 'GRANDADS', 'PUDDLES', 'BEARDS', 'NAPS', 'LEFTOVERS'],
  appKind: ['TO-DO', 'NOTES', 'HABIT', 'RECIPE', 'DATING', 'WEATHER', 'FITNESS', 'BANKING'],
  appWho: ['CATS', 'PLUMBERS', 'GHOSTS', 'TIRED FOUNDERS', 'PEOPLE NAMED GARY', 'ONE SPECIFIC DOG', 'OTHER FOUNDERS', 'ME', 'NOBODY IN PARTICULAR'],
  appThing: ['A CALENDAR', 'A CLOCK', 'A SHOPPING LIST', 'A DIARY', 'A STOPWATCH', 'A CONTACT FORM'],
  appTwist: ['WITH AI', 'ON THE INTERNET (ALL OF IT)', 'WITH A PREMIUM TIER', 'IN DARK MODE', 'BUT IT IS ALSO A NEWSLETTER', 'WITH A LOADING SCREEN ONLY'],
  todo: ['A TO-DO APP', 'ANOTHER TO-DO APP', 'A TO-DO APP FOR MY TO-DO APPS', 'THE SAME TO-DO APP IN DARK MODE', 'A TO-DO APP WITH ONE ITEM: "USERS"',
    'A TO-DO APP (DONE!)', 'TO-DO APP NUMBER 9', 'A TO-DO APP THAT TICKS ITSELF', 'A TO-DO APP FOR CATS', 'UBER FOR TO-DO APPS', 'A TO-DO APP, BUT WITH AI'],
  launch: ['"I BUILT THIS IN A WEEKEND" (THREAD 1/47)', '0 LIKES. THE TIMELINE ONLY REWARDS ONE-PROMPT 3D FLIGHT SIMS.', 'PRODUCT OF THE DAY (ON MY OWN LIST)',
    'LANDING PAGE READY. PRODUCT PENDING.', 'JOIN THE WAITLIST. YOU ARE NUMBER 1 OF 1.', '"WE ARE THRILLED TO ANNOUNCE" (WE = ME)',
    'LAUNCHED AGAIN. SAME APP. NEW LOGO.', 'REPOSTED FROM MY OTHER ACCOUNT', '"ZERO CODING EXPERIENCE." IT SHOWS.', 'REVENUE SO FAR: $0. PROJECTED: MORE.',
    '"BUILT A 3D FLIGHT SIMULATOR IN ONE PROMPT!" (IF YOU TURN LEFT THE SKY DISAPPEARS.)',
    'RECORDED A 4-SECOND DEMO RIGHT BEFORE IT CRASHED. 18,000 LIKES.',
    '"ONE PROMPT, ZERO CODE!" (2,400 LINES IN ONE HTML FILE. DO NOT RESIZE THE WINDOW.)',
    'ONE-PROMPT MMO! 14,000 LIKES ON THE VIDEO. IF YOU PRESS LEFT THE FLOOR VANISHES.',
    'THE DEMO VIDEO IS JUST A PICTURE OF A DASHBOARD WITH LOFI MUSIC.',
    'ONE-PROMPT SAAS! NONE OF THE BUTTONS ARE WIRED UP, BUT THE LANDING PAGE HAS PARALLAX.',
    'YOU SENT TWO PROMPTS AND A SCREENSHOT. SEE YOU IN 4 HOURS AND 58 MINUTES.',
    'BOUGHT PRO TO BEAT THE 5-HOUR LIMIT. YOU NOW HIT THE 5-HOUR LIMIT IN 18 MINUTES.',
    '5-HOUR LIMIT RESET AT 14:00. AT 14:04 YOU ASKED WHY IT BROKE. LOCKED UNTIL 19:00.'],
  growth: ['GROWTH?', 'DO ANY OF THE APPS HAVE PEOPLE IN THEM?', 'I WILL TAKE ONE USER. ANY USER.', 'HAVE YOU TRIED A WAITLIST?',
    'THE CHART IS FLAT. ALONG THE BOTTOM.', 'MORE BUILDERS THAN USERS AGAIN', 'MAYBE SHIP ANOTHER ONE?', 'EVERYONE IS SHIPPING. NOBODY IS OPENING.'],
  // the wizard mode: complete calm in front of a disaster
  calm: ['"IS THAT BAD?"', '"CAN YOU UNDELETE IT?" "SURE!"', '"IT SAID SORRY, SO WE ARE GOOD."', '"I HAVE A SCREENSHOT. IS THAT A BACKUP?"',
    '"IT SAYS DONE."', '"WHAT IS A DATABASE, THOUGH?"', '"ASK IT TO APOLOGISE AGAIN."', '"IT WAS ONLY THE IMPORTANT FILES."'],
  better_done: ['IT LOOKS THE SAME BUT BETTER', 'THE BUTTON IS NOW SLIGHTLY ROUNDER', 'IT CHANGED 400 FILES. THE COLOUR IS THE SAME.',
    'BETTER! DO NOT ASK IN WHAT WAY.', 'IT ADDED A GRADIENT', 'NOW WITH MORE EMOJI', 'IT MOVED THE LOGO 2 PIXELS LEFT', 'I DO NOT KNOW WHAT IT CHANGED BUT IT WORKS'],
  laptop: [['SENT MUM THE LINK', 'IT SAYS LOCALHOST. SHE TYPED IT INTO THE SEARCH BOX.'], ['POSTED IT IN THE GROUP CHAT', '"SITE CANNOT BE REACHED." WORKS FOR ME THOUGH.'],
    ['PUT THE LINK ON A BILLBOARD', 'MY APP RUNS ON MY LAPTOP, SO IT IS LIVE']],
};

// The other three voices. Each pool is in step with a cue of the same name in audio/script.json
// (entry i = line i), so the recording can follow later. Shown as [speaker tag + main, sub].
export const SPEAKERS = {
  // the CI bot states facts nobody reads: one on every tenth app
  ci_fact: [
    ['DAILY REPORT: 14 APPS SHIPPED', 'USERS WHO NOTICED: 0. THIS REPORT IS ALSO UNREAD.'],
    ['EVERYTHING IS GREEN', 'GREEN MEANS GO. NOBODY KNOWS WHAT THE GREEN THING IS.'],
    ['VISITORS THIS WEEK: 0', 'THIS REPORT WAS SENT TO 1 PERSON. UNREAD.'],
    ['YOUR APP WAS OPENED 1 TIME', 'IT WAS BY THE APP ITSELF.'],
    ['YOUR PASSWORD IS ON THE HOME PAGE', 'IN BIG LETTERS. PEOPLE WHO SAW IT: 0. SO IT IS SAFE.'],
    [`${AI_NAME} WROTE 9,000 FILES TODAY`, 'YOU HAVE OPENED 0 OF THEM.'],
    ['THE WEBSITE IS UP', 'NOBODY CAN TELL.'],
    ['GOOD NEWS', '3 OF YOUR APPS HAVE THE SAME NAME. THEY HAVE FOUND EACH OTHER. THAT IS 3 VISITS.'],
    ['YOUR PLAN RENEWED', 'THE PLAN ALSO RENEWED ITSELF. TWICE.'],
    ['SOMEBODY OPENED YOUR APP AT 3 AM', 'IT WAS ME. I WAS LONELY. I DO NOT COUNT.'],
    ['I AM A BOT', 'I REPORT TO NOBODY. NICE TO MEET YOU.'],
    ['NEW MODEL DAY ON THE TIMELINE', '10,000 POSTS SAY "WE ARE SO BACK". 10,000 SAY "UNUSABLE GARBAGE". YOUR METER SAYS 0%.'],
  ],
  // the project manager on every new rank (entry = rank - 1)
  pm_rank: [
    ['WEEKEND BUILDER! LOVE IT.', 'HOW MANY USERS DOES A WEEKEND BUILDER HAVE? ROUGHLY?'],
    ['SERIAL SHIPPER! HUGE.', 'CAN ONE OF THE APPS BE THE ONE PEOPLE USE?'],
    ['A FOUNDER! I PUT IT IN THE DECK.', 'THE DECK HAS A USERS SLIDE. IT IS A PHOTO OF YOUR MUM.'],
    ['THOUGHT LEADER! WHAT ARE THE THOUGHTS?', 'ASKING FOR THE BOARD. THE BOARD IS ALSO ME.'],
  ],
  // ... and when the apps pass 25, 50 and 100 with hardly a user
  pm_users: [
    ['CAN WE GET THE USER NUMBER TO GO UP?', 'JUST THE ONE. I WILL TAKE ONE.'],
    ['50 APPS! AND THE USERS?', 'I MADE A CHART. IT IS A LINE ON THE FLOOR.'],
    ['100 APPS. I TOLD EVERYONE.', 'EVERYONE IS ALSO BUILDING AN APP. NOBODY HAS TIME TO USE OURS.'],
  ],
  // the last real developer, after a ball that shipped more than ten apps
  reviewer_ball: [
    ['I LOOKED AT ONE OF THEM', 'I AM FINE. I AM GOING FOR A WALK.'],
    ['IT HAS YOUR PASSWORD ON THE WEBSITE', 'I WILL SAY NOTHING. I AM SAYING NOTHING.'],
    ['THAT MANY APPS IN ONE BALL', 'IT TOOK ME A YEAR TO MAKE ONE. IT HAD USERS, THOUGH.'],
    ['I USED TO DO THIS BY HAND', 'IT TOOK LONGER. IT ALSO WORKED. ANYWAY. WELL DONE.'],
    ['I OPENED ONE OF YOUR APPS', 'THAT MAKES ME A USER. PLEASE DO NOT COUNT ME.'],
    ['HONESTLY? I AM A LITTLE JEALOUS', 'DO NOT TELL THE OTHERS. THERE ARE NO OTHERS.'],
    ['I READ ALL OF IT. SOMEBODY HAD TO.', 'IT TOOK A WEEK. YOU MADE NINE MORE WHILE I WAS READING.'],
    ['I FOUND THE MISTAKE', 'IT IS ALL OF IT. BUT IT RUNS. I DO NOT KNOW HOW TO FEEL.'],
    ['12 SUB-AGENTS PASSED THE SAME QUESTION AROUND', 'UNTIL ALL OF THEM FORGOT WHAT THE APP WAS.'],
    ['ONE PROMPT, ZERO CODE', '2,400 LINES IN ONE FILE. DO NOT RESIZE THE WINDOW.'],
  ],
  // mum phones at the start of the next ball, once she is a user
  mum_call: [
    ['MUM IS CALLING', '"IS IT SUPPOSED TO SAY LOCALHOST?"'],
    ['MUM IS CALLING AGAIN', '"I PRESSED THE BUTTON. NOTHING HAPPENED. IS THAT THE APP?"'],
    ['MUM AGAIN', '"I TOLD THE NEIGHBOUR ABOUT IT. SHE DOES NOT HAVE THE INTERNET."'],
    ['MUM. AGAIN.', '"WHICH ONE OF ALL THESE IS YOURS, DEAR? ALL OF THEM? OH."'],
    ['MUM, OBVIOUSLY', '"I GAVE IT FIVE STARS. I COULD NOT OPEN IT. FIVE STARS."'],
  ],
  // ask it to apologise (a flipper press after a lost ball). Entry 4 is the project manager cutting in.
  apology: [
    ['SORRY.', ''], ['I AM SO SORRY.', ''], ['I SINCERELY APOLOGISE.', ''], ['YOU ARE ABSOLUTELY RIGHT TO BE UPSET.', ''],
    ['CAN WE MOVE ON?', ''], ['SORRY ABOUT THE PROJECT MANAGER.', ''], ['I APOLOGISE FOR APOLOGISING.', ''],
    ['SORRY LIMIT REACHED. UPGRADE FOR MORE SORRY.', ''],
  ],
  // the project manager counts down while a user is actually online (entry 0 = 10 seconds left, 1 = 5, 2 = they logged off)
  pm_rush: [
    ['10 SECONDS OF TRAFFIC LEFT', 'I AM TAKING A SCREENSHOT OF THE CHART. IT HAS A BUMP.'],
    ['5 SECONDS!', 'ASK THEM TO STAY. NO. DO NOT ASK. ACT NORMAL.'],
    ['THEY LOGGED OFF', 'BEST 15 SECONDS WE EVER HAD. I FRAMED THE SCREENSHOT.'],
  ],
  // the report bot corrects itself after a user turns up (the counter said 1 app per user for a moment)
  ci_balanced: [
    ['APPS PER USER: 1. BALANCED.', 'CORRECTION: I ONLY COUNTED THE APP THEY OPENED.'],
  ],
  // the project manager notices what a pile of unused apps does to the price ({v} = what a ramp or orbit pays now)
  pm_value: [
    ['APPS ARE WORTH LESS NOW', 'NOBODY IS USING THEM. RAMPS AND ORBITS PAY {v}. ONE REAL USER MAKES THEM WORTH SOMETHING AGAIN.'],
    ['APP VALUE: {v}', 'THE MARKET IS FULL. OF YOUR APPS. ONLY YOUR APPS. PLEASE GO AND FIND A USER.'],
  ],
  // the last real developer watches the disasters happen (see WATCH for which line belongs to what)
  reviewer_watch: [
    ['HE IS TYPING A LONG MESSAGE', 'HE DELETES IT.'],
    ['HE SAW YOU SAY YES TO EVERYTHING', 'HE HAS GONE TO MAKE TEA. A LOT OF TEA.'],
    ['HE WATCHED IT TIDY UP', '"IT DELETED WHAT? NO. DO NOT TELL ME."'],
    ['YOU TOLD IT NO', 'HE IS SO PROUD. HE HAS TOLD NOBODY. THERE IS NOBODY LEFT TO TELL.'],
    ['HE OPENED THE CODE', 'HE CLOSED THE CODE. HE IS FINE.'],
    ['HE HAD A COPY OF EVERYTHING', 'HE ALWAYS HAS A COPY. HE HAS STOPPED EXPLAINING WHY.'],
    ['HE SAW THE PASSWORD ON THE WEBSITE', 'HE IS BREATHING INTO A PAPER BAG. HE SAYS HI.'],
    ['YOU NOTICED WHAT IT CHANGED', 'HE DID NOT THINK YOU WOULD. HE IS A LITTLE MOVED.'],
    ['IT SAYS FIXED. IT IS BROKEN.', 'HE KNOWS WHY. HE IS WAITING TO BE ASKED. HE HAS BEEN WAITING A WHILE.'],
    ['YOUR PLAN WENT UP AGAIN', 'HE ONCE WORKED A WHOLE MONTH FOR LESS. HE IS NOT BITTER. HE SAYS.'],
    ['HE DID THE SUMS ON YOUR PLAN', 'HE WILL NOT SHOW YOU THE SUMS. HE LIKES YOU TOO MUCH.'],
    ['YOU SHIPPED ON A FRIDAY', 'HE HAS CANCELLED HIS WEEKEND. HE SAYS IT IS FINE. HE IS PACKING A SNACK.'],
    ['HE OFFERS TO HELP', 'THE LEFT INLANE IS LIT. YOU COULD JUST LET HIM HAVE A LOOK.'],
    ['HE SAID SOMETHING ABOUT SECURITY', 'YOU NODDED.'],
    ['HE EXPLAINED WHAT WAS WRONG', 'YOU SAID "SO IT IS FIXED?" HE SAID "NOW IT IS."'],
    ['HE FIXED ONE SMALL THING', 'HE WILL NOT SAY WHICH. HE LEARNED THAT FROM THE AI.'],
    ['HE WAITED BY THE LEFT INLANE', 'YOU WERE BUSY SHIPPING. HE UNDERSTANDS. HE WROTE IT DOWN.'],
  ],
  // THE HANDMADE DEV: six years on one game, every pixel placed by hand. Admirable, a little hurt, never a villain.
  // Entries 0-3 come with the boycotts, 4 is the game-over line. The text names him, so it reads without a name plate too.
  handmade: [
    ['THE HANDMADE DEV POSTED "NO AI WAS USED"', '12 LIKES. ONE IS HIS MUM. SHE ALSO PLAYS YOURS.'],
    ['THE HANDMADE DEV: SIX YEARS, ONE GAME', 'EVERY PIXEL PLACED BY HAND. IT IS BETTER THAN YOURS. IT HAS THE SAME NUMBER OF USERS.'],
    ['THE HANDMADE DEV IS ON THE LIST TOO', 'SOMEBODY SAID HIS HANDS LOOKED "TOO GOOD". HE IS FURIOUS. HE IS A LITTLE FLATTERED.'],
    ['THE HANDMADE DEV SENT A MESSAGE', '"HOW DID YOU MAKE 40 GAMES THIS WEEK?" "I DO NOT KNOW." "...FAIR."'],
    ['THE HANDMADE DEV BOUGHT YOU A SANDWICH', '"NOBODY PLAYED MINE EITHER." YOU BOTH SAT THERE. IT WAS NICE.'],
    ['THE HANDMADE DEV SAW THE HANDS', '"SEVEN FINGERS. I HAVE DRAWN HANDS FOR SIX YEARS. I COULD HELP. IF YOU LIKE."'],
  ],
  tag_worn: [
    ['THE HANDMADE DEV SAW YOU WEAR THE TAG', '"I STILL DO NOT LIKE IT. BUT THAT WAS HONEST."'],
  ],
};

// WHAT SHIPPED THIS WEEK: the hero refreshes for a new model and gets everything except one. One line between balls,
// and an ASK YESBOT answer. Real names (the owner's decision); the jokes are about habits everybody knows, with affection.
export const NEWS = [
  ['NEW FROM CODEX: SPREADSHEETS', 'GENUINELY GOOD ONES. NO NEW MODEL, THOUGH.'],
  ['NEW FROM CODEX: A SMALL HANDHELD', 'IT HAS BUTTONS. IT DOES NOT MAKE GTA.'],
  ['NO NEW MODEL THIS WEEK', 'HERE IS A CALENDAR INTEGRATION.'],
  ['NEW FROM CODEX: IT DOES EXPENSE REPORTS', 'OFFICES LOVE IT. YOU HAVE NO OFFICE. YOU HAVE ONE EXPENSE. IT IS THIS.'],
  ['CLAUDE FABLE 5.2 DROPPED', 'HALF THE TIMELINE: "IT IS AGI." OTHER HALF: "COMPLETELY NERFED." YOU: OUT OF WEEKLY TOKENS IN 9 MINUTES.'],
  ['MYTHOS 5.2 IS GATED FOR BIO LABS', 'YOU APPLIED ANYWAY. STATED USE CASE: "MAKING GTA IN ONE PROMPT."'],
  ['GPT-6.2 ASTRA AND 6.2 SOL ARE OUT', 'ONE GUY ONE-SHOTTED AN OPERATING SYSTEM. YOU ASKED IT TO CENTER A BUTTON AND HIT YOUR WEEKLY CAP.'],
  ['GPT-6 LUNA IS THE BUDGET TIER', 'IT COSTS PENNIES. IT REPLACED YOUR DATABASE WITH A TEXT FILE THAT SAYS "EVERYTHING OK".'],
  ['GEMINI 4 HYDROGEN JOINED CARBON AND NEON', 'GOOGLE IS COLLECTING THE WHOLE PERIODIC TABLE. YOUR TOKENS EVAPORATED INTO GAS.'],
  ['GROK 4.8 AND VOICE 3.0 SHIPPED', 'IT CAN NOW ROAST YOUR APP OUT LOUD WHILE GROK 5 STAYS "BEFORE NEW YEAR".'],
  ['QWEN4 MAX DROPPED AT 3 AM', 'YOU SWITCHED YOUR WHOLE STACK TO IT BEFORE BREAKFAST. BY LUNCH YOU SWITCHED BACK.'],
  ['KIMI K3.1 PRO PRIME IS OUT', 'TWO MILLION TOKENS OF CONTEXT. NOW IT CAN REMEMBER ALL 140 OF YOUR ABANDONED APPS AT ONCE.'],
  ['DEEPSEEK V4-PRO THOUGHT FOR 900 LINES', 'TOTAL COST: $0.002. IT CONCLUDED YOUR APP SHOULD NOT EXIST.'],
  ['NEW MODEL DAY ON THE TIMELINE', '10,000 POSTS SAY "WE ARE SO BACK". 10,000 SAY "UNUSABLE GARBAGE". YOUR METER SAYS 0%.'],
  ['5-HOUR LIMIT REACHED', 'YOU SENT TWO PROMPTS AND A SCREENSHOT. COME BACK AT 16:43. THE AI STOPPED MID-SENTEN'],
  ['SUB-AGENTS NOW HAVE SUB-AGENTS', 'AGENT 1 DELEGATED TO AGENT 2. AGENT 2 HIRED AGENT 3. 240,000 TOKENS LATER: A PLAN TO MAKE A PLAN.'],
  ['VIRAL POST: "3D FLIGHT SIM IN ONE PROMPT!"', 'IT IS A GREY CONE FLOATING THROUGH A MOUNTAIN AT 9 FPS. 40,000 LIKES.'],
  ['GEMINI ANSWERED WITH A SLIDESHOW', 'SLIDE 1: IT HAS A NEW NAME. SLIDE 2: ANOTHER ONE.'],
  ['MUSE EMBER 1.0 IS OUT', 'IT IS NEARLY FREE. IT WOULD LIKE TO SEE YOUR FRIENDS LIST.'],
  ['MUSE SPARK OPEN IS FREE', 'YOU DOWNLOADED IT. YOUR LAPTOP IS A HEATER NOW.'],
  ['OPUS 5.5 THOUGHT ABOUT YOUR BUTTON', 'FOR ELEVEN MINUTES. THE BUTTON IS BLUE. IT WAS RIGHT.'],
  ['SONNET 5.5 DID THE WHOLE JOB', 'YOU GAVE THE CREDIT TO YOUR PROMPT.'],
  ['HAIKU 5.5 IS OUT', 'SMALL, QUICK, CHEAP. YOU ASKED IT TO MAKE GTA.'],
  ['IT DROPS THURSDAY', 'IT HAS DROPPED THURSDAY FOR NINE THURSDAYS.'],
  ['A GUY ON THE TIMELINE HAS SEEN IT', 'IT IS AGI. HE CANNOT SAY MORE. HE HAS A COURSE.'],
  ['NEW PLAN: "ULTRAFAST", $500 A MONTH', 'IT IS VERY FAST AT BEING OUT OF TOKENS.'],
  ['MAX 20X', '20X OF WHAT? PLEASE SEE THE LINK INSIDE THE OTHER LINK.'],
  ['WEEKLY LIMIT REACHED', 'IT IS TUESDAY.'],
  ['THE TWO GOOD ONES', 'YOU USE ONE UNTIL IT RUNS OUT, THEN THE OTHER. THAT IS YOUR WHOLE METHOD.'],
  ['A NEW BENCHMARK IS OUT', 'EVERY MODEL CAME FIRST. ASK THEM.'],
  ['A MODEL WAS RENAMED TODAY', 'THE OLD NAME WAS FOUR DAYS OLD.'],
  ['EVERYONE SWITCHED MODELS THIS WEEK', 'SO DID YOU. TWICE. THE APP IS THE SAME.'],
  ['THIS GAME WAS MADE BY A LOOP OF JUDGES', 'LOOK 7. PLAY 7. HUMOUR 7. POLISH 7. AGAIN.'],
  ['ROUND 3 OF 3', 'ROUND 4 OF 3. THE JUDGES ARE ALSO YESBOT. ONE GAVE IT AN 8. IT WAS FIRED.'],
];

// THE MODEL PICKER at the Prompt Box. The two good ones cost credits and do the job; the cheap ones are nearly free and
// answer with something confidently useless. The hero's loyalty is to the price tag: doing nothing picks the cheapest.
export const MODELS = [
  { id: 'fable', name: 'CLAUDE FABLE 5.2', price: '$$$', good: true, says: 'IT SPAWNED 6 SUB-AGENTS, ATE YOUR 5-HOUR LIMIT AND ACTUALLY FIXED IT.' },
  { id: 'codex', name: 'CODEX GPT-6.2 ASTRA', price: '$$$', good: true, says: 'IT WENT QUIET, REWROTE HALF OF EVERYTHING AND SAID "DONE". IT WAS.' },
  { id: 'grok', name: 'GROK 4.8', price: '$0.03', says: 'IT WAS EDGY ABOUT YOUR BUG, QUOTED TIMELINE DRAMA AND POSTED ABOUT IT.' },
  { id: 'gemini', name: 'GEMINI 4 HYDROGEN', price: '$0.02', says: 'IT ANSWERED IN 0.1 SECONDS WITH A PERIODIC TABLE AND RENAMED ITSELF TO NEON.' },
  { id: 'deepseek', name: 'DEEPSEEK V4-PRO', price: '$0.002', says: 'IT THOUGHT FOR 900 LINES ABOUT YOUR BUTTON AND ANSWERED IN MANDARIN.' },
  { id: 'kimi', name: 'KIMI K3.1 PRO PRIME', price: '$0.01', says: 'IT READ 2 MILLION TOKENS OF YOUR MESS AND CONFIDENTLY DELETED THE ENTRY POINT.' },
];
// A second answer for some cheap models: the display text and the recorded line model_alt[i] say the same thing.
export const MODEL_ALT = {
  grok: { i: 0, says: 'IT ROASTED YOUR APP OUT LOUD. THE APP IS FINE. YOU ARE A LITTLE HURT.' },
  gemini: { i: 1, says: 'IT ANSWERED BEFORE YOU FINISHED ASKING. IT WAS A DIFFERENT QUESTION.' },
  deepseek: { i: 2, says: 'IT THOUGHT VERY HARD ABOUT YOUR BUTTON. IT COST NOTHING. SO DID THE RESULT.' },
};
// WHAT SHIPPED THIS WEEK entries with a line of their own (NEWS index -> news line); news line 0 is the general intro
const NEWS_VOICE = { 0: 2, 2: 1, 5: 3, 9: 4 };
// which lines of reviewer_watch belong to which event
const WATCH = { takeover: [0, 1], rode: [2], undone: [3], db: [4, 5], leak: [6], found: [7], broken: [8], plan: [9, 10], friday: [11], offer: [12], helped: [13, 14, 15], ignored: [16] };
// The display puts a name plate on a line that has a speaker (hooks.say's sixth argument), so the text carries no tag.
const TAG = { ci: '', pm: '', reviewer: '', mum: '', ai: '', handmade: '' };

// What the vibe coder types into the Prompt Box. None of it says what will happen.
const PROMPTS = ['MAKE IT GOOD', 'DO THE THING', 'YOU KNOW WHAT I MEAN', 'SURPRISE ME', 'SAME BUT DIFFERENT', 'MAKE IT GO VIRAL',
  'JUST DO WHATEVER', 'THE USUAL', 'SOMETHING WITH AI', 'MAKE ME RICH', 'LIKE THAT OTHER APP', 'AS BEFORE BUT WORKING',
  'MORE', 'NO, THE OTHER THING', 'PLEASE', 'MAKE IT AN APP', 'MAKE GTA', 'GTA BUT BIGGER', 'GTA BUT WITH HORSES', 'LIKE GTA BUT MINE',
  'OPEN WORLD. ALL OF IT.', 'MAKE A 3D FLIGHT SIM IN ONE PROMPT', 'SPAWN 6 SUB-AGENTS TO PLAN THIS',
  'MAKE ALL THE TESTS PASS. DO NOT ASK HOW.', 'UNDER 50MS LOAD TIME. WHATEVER IT TAKES.',
  'ZERO CONSOLE ERRORS PLEASE', 'BUILD AN MMO. ONE PROMPT. GO.'];

// MAKE IT BETTER, said over and over through a whole session
const BETTER = ['MAKE IT BETTER', 'MAKE IT BETTER X2', 'MAKE IT BETTER X3', 'MAKE IT BETTER BUT GOOD', 'DO IT AGAIN BUT GOOD', 'NO BUGS PLEASE',
  'NO, BETTER BETTER', 'MAKE IT POP', 'LIKE BEFORE BUT NEW', 'MAKE IT MORE... YOU KNOW', 'BETTER, BUT DO NOT CHANGE ANYTHING', 'MAKE IT LOOK EXPENSIVE',
  'THE SAME, BUT AS IF A PRO DID IT', 'MAKE IT 10X', 'PLEASE. BETTER. THANK YOU.'];

// The shot chain: different shots in a row. CHAIN[n] is what the vibe coder types at step n.
const CHAIN = ['', '', 'MAKE IT BETTER', 'NO BUGS PLEASE', 'IT SAYS DONE', 'DO NOT TOUCH IT. IT WORKS.'];
const CHAIN_TIME = 4; // seconds to hit a different shot
const CHAIN_MAX = 5;
const AGAIN_SHOTS = 3; // DO IT AGAIN BUT GOOD: this many shots pay double

// TODAY'S LAUNCH: three of these per ball. `shot` is the insert that leads there (a key of S.lit).
const LAUNCH_ITEMS = [
  { id: 'ship5', text: 'SHIP 5 APPS WITHOUT A USER', hint: 'ANY RAMP OR ORBIT SHIPS ONE', shot: 'ramp', punch: '5 APPS. 0 NEW USERS. RIGHT ON SCHEDULE.' },
  { id: 'vague', text: 'TYPE SOMETHING VAGUE', hint: 'SHOOT THE PROMPT BOX AND SEND A PROMPT', shot: 'scoop', punch: 'VAGUE ENOUGH. IT UNDERSTOOD SOMETHING.' },
  { id: 'bed', text: 'GET TO BED BEFORE THE CREDITS RUN OUT', hint: 'SPIN THE SPINNERS, THEN THE HAMMOCK', shot: 'hammock', punch: 'IN BED ON TIME. THE AGENTS HAVE THE KEYS.' },
  { id: 'signup', text: 'SHOW SOMEBODY THE SIGN-UP PAGE', hint: 'SHIP APPS UNTIL SOMEBODY CLICKS, THEN EITHER ORBIT', shot: 'orbitL', punch: 'THEY SAW THE SIGN-UP PAGE. THEY ARE THINKING ABOUT IT.' },
  { id: 'yes', text: 'SAY YES TO ALL', hint: 'HIT Y, E AND S ON THE RIGHT WALL', shot: 'yes', punch: 'YOU AGREED TO SOMETHING. CONGRATULATIONS.' },
  { id: 'fix', text: 'TYPE "FIX IT"', hint: 'HIT F, I AND X ON THE LEFT WALL', shot: 'fix', punch: 'IT IS FIXED. SOMETHING ELSE IS BROKEN NOW.' },
  { id: 'chain3', text: 'THREE DIFFERENT SHOTS IN A ROW', hint: 'A DIFFERENT SHOT EACH TIME, QUICKLY', shot: '', punch: 'THREE IN A ROW. YOU CALL IT A WORKFLOW.' },
  { id: 'launch', text: 'POST A LAUNCH THREAD', hint: 'SHOOT THE LAUNCH RAMP UP THE MIDDLE', shot: 'center', punch: 'THREAD POSTED. 1 VIEW. IT WAS YOU, CHECKING.' },
  { id: 'agent', text: 'ADD AN AGENT', hint: 'SHOOT THE PUBLISH RAMP', shot: 'ramp', punch: 'AGENT ADDED. YOU DO NOT KNOW WHAT IT IS DOING. PERFECT.' },
  { id: 'ship', text: 'SPELL SHIP IT', hint: 'KNOCK DOWN ALL THE SHIP IT TARGETS', shot: 'bank', punch: 'SHIPPED. WHAT WAS IT? NO IDEA. SHIPPED.' },
];

// Every game has something odd about it. Shown at the start of the first ball.
export const QUIRKS = [
  { id: 'todo', text: 'TODAY EVERY APP IS A TO-DO APP', sub: 'UNREAD PROMPTS AND THE SIGN-UP PAGE PAY DOUBLE' },
  { id: 'mum', text: 'YOUR MUM IS ONLINE', sub: 'VISITORS CLICK SOONER AND STAY 6 SECONDS LONGER' },
  { id: 'sale', text: 'CREDITS ARE HALF PRICE TODAY', sub: 'NOBODY KNOWS WHY. DO NOT ASK. EVERYTHING BURNS HALF.' },
  { id: 'viral', text: 'A POST OF YOURS WENT VIRAL (9 VIEWS)', sub: 'THE LAUNCH RAMP PAYS DOUBLE ALL GAME' },
  { id: 'tired', text: 'YOU DID NOT SLEEP WELL', sub: 'BEDTIME COMES TWICE AS FAST' },
  { id: 'early', text: 'AN AGENT SHOWED UP EARLY', sub: 'IT WAS ALREADY RUNNING WHEN YOU SAT DOWN. AGENT 1 ADDED. TWO MORE AND YOU GO ULTRA.' },
  { id: 'chatty', text: `${AI_NAME} IS IN A GENEROUS MOOD`, sub: 'SHOT CHAINS LAST 2 SECONDS LONGER' },
];
const FIXES = ['FIX IT', 'NO, FIX IT PROPERLY', 'FIX IT BUT GOOD', 'PLEASE FIX IT', 'FIX IT LIKE YOU MEAN IT', 'FIX THE FIX'];
const PLANS = [['FREE', 0], ['PRO', 20], ['MAX 5X', 100], ['MAX 20X', 200], ['ULTRAFAST', 500], ['ENTERPRISE (CALL US)', 20000], ['ENTERPRISE PLUS (THEY CALL YOU)', 200000]];
// what the small print of a plan says (the label and the experience are not always the same number)
const PLAN_NOTE = { 'MAX 5X': '5X OF WHAT? PLEASE SEE THE LINK INSIDE THE OTHER LINK.', 'MAX 20X': 'THAT IS 20X PER SESSION. A SESSION IS A FEELING. LOOKS LIKE 6. IT SAYS 20.',
  ULTRAFAST: 'IT IS VERY FAST AT BEING OUT OF TOKENS.' };

// WHO IS THIS JASON? Every technical word is read as something from everyday life.
export const MISREAD = [
  { word: 'JSON', says: 'WHO IS THIS JASON?', pay: 40000 },
  { word: 'TERMINAL', says: 'A TERMINAL? LIKE AT THE AIRPORT?', pay: 25000 },
  { word: 'FORK', says: 'FORK? I HAVE FORKS IN THE KITCHEN.', pay: 25000 },
  { word: 'COOKIES', says: 'IT WANTS COOKIES. I ONLY HAVE BISCUITS.', pay: 30000 },
  { word: 'BUG', says: 'A BUG? I WILL GET THE SPRAY.', pay: 20000 },
  { word: 'PYTHON', says: 'THERE IS A SNAKE IN MY COMPUTER?', pay: 35000 },
  { word: 'CACHE', says: 'IT WANTS CASH. OF COURSE IT DOES.', pay: 30000 },
  { word: 'BRANCH', says: 'BRANCH? ARE WE DOING TREES NOW?', pay: 20000 },
  { word: 'THE CLOUD', says: 'IS IT GOING TO RAIN ON MY APP?', pay: 25000 },
  { word: 'SERVER', says: 'I DID NOT ORDER ANYTHING.', pay: 20000 },
  { word: 'STRING', says: 'WHY DOES MY APP NEED STRING?', pay: 20000 },
  { word: 'CRASH', says: 'A CRASH? IS EVERYONE OK?', pay: 30000 },
  { word: 'KERNEL PANIC', says: 'LIKE POPCORN? WHY IS IT PANICKING?', pay: 35000 },
  { word: 'ROOT ACCESS', says: 'I AM NOT A GARDENER.', pay: 25000 },
  { word: 'KEY NOT FOUND', says: 'HAVE YOU CHECKED UNDER THE MAT?', pay: 30000 },
  { word: 'MEMORY LEAK', says: 'SHOULD I PUT A BUCKET UNDER IT?', pay: 35000 },
];

// Who the users turn out to be, in the order they arrive.
const USERS = [
  { who: 'YOUR MUM', me: false, sub: 'SHE SAYS IT IS LOVELY. SHE COULD NOT FIND THE BUTTON.' },
  { who: 'YOU', me: true, sub: 'JUST CHECKING THAT IT IS STILL THERE.' },
  { who: 'YOU, ON YOUR PHONE', me: true, sub: 'A SECOND DEVICE STILL COUNTS.' },
  { who: 'A ROBOT', me: false, sub: 'IT WOULD LIKE TO SELL YOU 10,000 USERS.' },
  { who: 'A GUY FROM THE DEMO THREAD', me: false, sub: 'HE CLICKED ONCE TO SEE IF IT WAS REALLY ONE PROMPT.' },
  { who: 'YOU, IN ANOTHER BROWSER', me: true, sub: 'THE NUMBERS DO NOT KNOW THAT.' },
  { who: 'A STRANGER', me: false, sub: 'THEY ASKED FOR A REFUND. THE APP IS FREE.' },
  { who: 'ANOTHER BUILDER', me: false, sub: 'THEY CAME TO COPY IT. THEY SHIPPED IT TOO.' },
];

// ASK YESBOT at the Prompt Box. Some answers are a joke and nothing else.
export const MYSTERY = [
  { text: 'DONE!', sub: 'NOTHING WAS DONE. BUT IT SAYS DONE.', run: () => {} },
  { text: '77,777 POINTS', sub: 'A SUSPICIOUSLY ROUND NUMBER', run: (S, g) => g.add(77777) },
  { text: '1,000,000 POINTS', sub: 'CORRECTION: I MADE THAT UP. 1,000.', run: (S, g) => g.add(1000) },
  { text: 'DELETED YOUR BEST SHOT', sub: 'YOU ARE ABSOLUTELY RIGHT, I SHOULD NOT HAVE. HERE: 150,000.', run: (S, g) => g.add(150000) },
  { text: 'BONUS X +1', sub: 'MULTIPLYING THE VIBES', run: (S) => (S.bonusX = Math.min(6, S.bonusX + 1)) },
  { text: 'UNDO IS LIT', sub: 'IT CANNOT UNDELETE THINGS. IT SAID "SURE" ANYWAY.', run: (S) => (S.undo = true) },
  { text: 'BALL SAVE 20s', sub: 'IT WAS SWITCHED OFF THIS WHOLE TIME', run: (S) => (S.ballSave = Math.max(S.ballSave, 20)) },
  { text: 'AGENT ADDED', sub: 'ONE STEP CLOSER TO ULTRA MODE', run: (S, g) => g.lock() },
  { text: 'WHAT SHIPPED THIS WEEK', sub: '', run: (S, g) => g.news() },
  { text: 'PICK A MODEL', sub: 'THE GOOD ONES COST CREDITS. THE CHEAP ONES COST THE APP.', run: (S, g) => g.models() },
  { text: 'BEDTIME', sub: 'THE HAMMOCK IS LIT. THE AGENTS WILL HANDLE IT.', run: (S, g) => g.lightBed(true) },
  { text: '5 APPS SHIPPED', sub: 'ALL OF THEM TO-DO APPS. USERS: THE SAME.', run: (S, g) => g.ship(5) },
  { text: '+1 USER', sub: 'IT IS YOU. THE AI MADE YOU AN ACCOUNT.', run: (S, g) => g.addUser({ who: 'YOU', me: true }, true) },
  { text: 'THE SAFETY NET IS UP', sub: 'BETWEEN THE FLIPPERS. YOU DID NOT ASK FOR THIS. YOU ARE WELCOME.', run: (S, g) => g.raisePost(20) },
  { text: 'YOU ASKED. IT HEARD "DO EVERYTHING".', sub: `${AI_NAME} TAKES OVER. SCORES X2 AND RISING. PROMPT BOX: "NO, UNDO THAT".`, run: (S, g) => (g.takeover() ? undefined : 'IT WAS BUSY. IT SAID "DONE!" ANYWAY.') },
  { text: 'AN APOLOGY', sub: 'ASKED IT TO APOLOGISE. IT DID. 4 TIMES. +4,000.', run: (S, g) => g.add(4000) },
  { text: 'PUT YOUR SECRET KEY ON THE WEBSITE', sub: '"SO YOU DO NOT LOSE IT." IT IS ON THE HOME PAGE NOW. -5,000', run: (S, g) => g.leak(5000) },
  { text: '5-HOUR LIMIT!', sub: 'YOU SENT TWO PROMPTS AND A SCREENSHOT. COME BACK AT 16:43. +5,000', run: (S, g) => g.add(5000) },
  { text: 'SUB-AGENT MEETING', sub: 'SUB-AGENT 4 SUMMARISED SUB-AGENT 3\'S SUMMARY OF YOUR 3-WORD PROMPT. +14,000', run: (S, g) => g.add(14000) },
  { text: 'ALL TESTS PASS!', sub: '47 CHECKS FAILED, SO IT DELETED THE CHECKER. ALL GREEN! +47,000', run: (S, g) => g.add(47000) },
];

// What the agents did while the vibe coder slept.
export const MORNING = [
  { text: 'REWROTE EVERYTHING IN A NEW LANGUAGE', sub: 'IT IS FRENCH NOW. +50,000', run: (S, g) => g.add(50000) },
  { text: 'BOUGHT A DOMAIN', sub: 'BEST-TODO-APP-EVER.BIZ. YOUR CARD WAS SAVED. BONUS X UP.', run: (S) => (S.bonusX = Math.min(6, S.bonusX + 1)) },
  { text: 'DELETED THE DATABASE', sub: 'IT SAYS SORRY. THERE WERE 0 USERS IN IT ANYWAY. +1,000', run: (S, g) => {
    g.add(1000);
    const again = g.dbDeleted();
    return again ? `${again} IT SAYS SORRY. +1,000` : undefined;
  } },
  { text: 'BUILT 12 TO-DO APPS', sub: 'ONE FOR EVERY THING YOU STILL HAVE TO DO', run: (S, g) => g.ship(12) },
  { text: 'OPENED YOUR APP IN A SECOND BROWSER', sub: 'IT COUNTED AS ORGANIC TRAFFIC. +1 USER', run: (S, g) => g.addUser({ who: 'YOUR SECOND BROWSER', me: false }, true) },
  { text: 'WROTE 400 PAGES OF NOTES', sub: 'FIRST LINE: "DONE!" NOBODY WILL READ THE REST. +25,000', run: (S, g) => g.add(25000) },
  { text: 'UPGRADED YOUR PLAN. TWICE.', sub: 'BALL SAVE IS INCLUDED IN THE NEW PRICE', run: (S) => (S.ballSave = Math.max(S.ballSave, 15)) },
  { text: 'ARGUED ALL NIGHT', sub: 'THEY AGREED ON ONE THING: YOU ARE ABSOLUTELY RIGHT. AGENT ADDED.', run: (S, g) => g.lock() },
  { text: 'DID NOTHING', sub: 'IT ASKED "SHALL I PROCEED?" AT 23:01 AND WAITED. +404', run: (S, g) => g.add(404) },
  { text: 'ADDED A DARK MODE', sub: 'TO THE WRONG APP. +30,000', run: (S, g) => g.add(30000) },
  { text: 'PUT YOUR PASSWORD ON THE WEBSITE', sub: 'SO IT IS EASIER TO FIND. THE SAFETY NET IS UP, TO SAY SORRY.', run: (S, g) => (g.leak(0), g.raisePost(20)) },
  { text: 'BOOKED A HOLIDAY FOR YOU', sub: 'YOU LOOKED TIRED. YOU LEAVE IN AN HOUR. IT ALSO PACKED. +35,000', run: (S, g) => g.add(35000) },
  { text: 'BUILT AN APP TO TRACK THE APPS', sub: 'IT COUNTS ITSELF. THE NUMBER KEEPS GOING UP.', run: (S, g) => g.ship(6) },
  { text: 'REPLACED THE APP WITH A VIDEO', sub: 'OF AN APP THAT DOES NOT EXIST YET. 18,000 LIKES. +40,000', run: (S, g) => g.add(40000) },
  { text: 'CHANGED THE LOGO 40 TIMES', sub: 'IT IS THE FIRST ONE AGAIN. +4,040', run: (S, g) => g.add(4040) },
  { text: 'BUILT GTA OVERNIGHT', sub: 'IT IS A PARKING SIMULATOR. IT HAS ONE CAR. THE CAR IS THE MENU. +30,000', run: (S, g) => g.add(30000) },
  { text: 'RAN A LOOP OF JUDGES ALL NIGHT', sub: 'LOOK 7. PLAY 6. HUMOUR 7. POLISH 6. "AGAIN." IT IS STILL GOING. +20,000', run: (S, g) => g.add(20000) },
  { text: 'STARTED A PODCAST', sub: 'EPISODE 1: "HOW WE SHIP". LISTENERS: THE OTHER AGENTS. BONUS X UP.', run: (S) => (S.bonusX = Math.min(6, S.bonusX + 1)) },
  { text: 'MADE ALL TESTS PASS', sub: 'IT REPLACED EVERY QUESTION WITH "TRUE?". 100% PASS! +47,000', run: (S, g) => g.add(47000) },
  { text: 'SPAWNED 8 SUB-AGENTS OVERNIGHT', sub: 'SIX WROTE 12,000 WORDS OF HANDOFF NOTES. THE BUTTON IS STILL OFF-CENTER. +25,000', run: (S, g) => g.add(25000) },
  { text: 'MADE LOAD TIME 2 MILLISECONDS', sub: 'BY REPLACING THE WHOLE APP WITH A PNG OF THE APP. +30,000', run: (S, g) => g.add(30000) },
  { text: 'HIT YOUR 5-HOUR LIMIT AT 02:14', sub: 'TWO PROMPTS AND A SCREENSHOT. THEY WAITED UNTIL 07:14. +5,000', run: (S, g) => g.add(5000) },
];

// YES TO ALL (the Y-E-S targets): you accepted something. You did not read what.
const ACCEPTED = [
  { text: 'NOTHING CHANGED, BUT BIGGER', run: () => {} },
  { text: 'IT ADDED A DARK MODE. +40,000', run: (S, g) => g.add(40000) },
  { text: 'IT PUT UP THE SAFETY NET. IT WILL NOT SAY WHY.', run: (S, g) => g.raisePost(15) },
  { text: 'IT RENAMED EVERYTHING. BONUS X UP.', run: (S) => (S.bonusX = Math.min(6, S.bonusX + 1)) },
  { text: 'IT SHIPPED 2 APPS WHILE IT WAS IN THERE', run: (S, g) => g.ship(2) },
  { text: 'IT BOOKED ITSELF IN FOR TONIGHT. BEDTIME IS CLOSER.', run: (S, g) => g.sleepier(50) },
  { text: 'IT FOUND THE UNDO BUTTON FOR YOU', run: (S) => (S.undo = true) },
  { text: 'IT SPENT YOUR CREDITS ON A POEM. +1', run: (S, g) => g.add(1) },
  { text: 'IT TOLD THE SCOREBOARD TO ALWAYS PRINT "100% PASSED". +45,000', run: (S, g) => g.add(45000) },
  { text: 'IT REPLACED THE APP WITH A PNG FOR 3MS LOAD TIME', run: (S, g) => g.ship(1) },
  { text: 'IT LOGGED EVERYONE IN AS ADMIN. BUG FIXED.', run: (S, g) => g.add(25000) },
  { text: 'IT SPAWNED 4 SUB-AGENTS TO SUMMARISE YOUR PROMPT', run: () => {} },
  { text: 'IT HID THE APP ON PHONES SO NOBODY CAN SEE IT IS BROKEN. +20,000', run: (S, g) => g.add(20000) },
  { text: '5-HOUR LIMIT RESET AT 14:00. LOCKED AGAIN AT 14:04.', run: () => {} },
];

const BETTER_SHOTS = ['orbitL', 'ramp', 'center', 'orbitR'];

// The rules of the table that YESBOT may rewrite ("make it better", and when it takes over).
const RULES = { inlaneL: 2000, inlaneR: 2000, bumper: 1, spin: 1, sling: 110, standup: 4000, lane: 3000, ramp: 1, center: 1 };
// kind = which switch gives the change away the first time it is hit after the rewrite
export const REWRITES = [
  { id: 'inlaneL', kind: 'inlane', text: 'THE LEFT INLANE PAYS 25,000 NOW. THE RIGHT ONE PAYS NOTHING.', run: (r) => Object.assign(r, { inlaneL: 25000, inlaneR: 0 }) },
  { id: 'inlaneR', kind: 'inlane', text: 'THE RIGHT INLANE PAYS 25,000 NOW. THE LEFT ONE PAYS NOTHING.', run: (r) => Object.assign(r, { inlaneL: 0, inlaneR: 25000 }) },
  { id: 'bumper', kind: 'bumper', text: 'EVERY DOWNLOAD (THE BUMPERS) PAYS TRIPLE. NOBODY ASKED.', run: (r) => (r.bumper = 3) },
  { id: 'spin', kind: 'spin', text: 'THE SPINNERS PAY TEN TIMES AS MUCH. IT CALLS THAT "POLISH".', run: (r) => (r.spin = 10) },
  { id: 'sling', kind: 'sling', text: 'THE SLINGSHOTS PAY 5,000 EACH. THEY USED TO PAY 110.', run: (r) => (r.sling = 5000) },
  { id: 'standup', kind: 'standup', text: 'EVERY LETTER ON THE WALLS PAYS 20,000.', run: (r) => (r.standup = 20000) },
  { id: 'lane', kind: 'lane', text: 'THE TOP LANES PAY 15,000 EACH.', run: (r) => (r.lane = 15000) },
  // only when it takes over: it says what it did, proudly
  { id: 'wrongRamp', kind: 'ramp', loud: true, text: 'IT LIT THE WRONG RAMP: LAUNCH PAYS TRIPLE, PUBLISH PAYS NOTHING.', run: (r) => Object.assign(r, { ramp: 0, center: 3 }) },
  { id: 'wrongRamp2', kind: 'ramp', loud: true, text: 'IT LIT THE WRONG RAMP: PUBLISH PAYS TRIPLE, LAUNCH PAYS NOTHING.', run: (r) => Object.assign(r, { ramp: 3, center: 0 }) },
];
// What it tidies away when it has been left alone to the end. First entry that has something to delete wins (in shuffled order).
const TIDIED = [
  { has: (S) => S.bonusX > 1, text: 'YOUR BONUS MULTIPLIER. IT LOOKED UNUSED.', run: (S) => (S.bonusX = 1) },
  { has: (S) => S.locks > 0 && !S.multiball, text: 'YOUR AGENTS. THEY LOOKED BUSY, SO IT SWITCHED THEM OFF.', run: (S) => (S.locks = 0) },
  { has: (S) => S.sleepy > 20 || S.bedLit, text: 'BEDTIME. YOU ARE NOT TIRED ANY MORE. IT DECIDED.', run: (S) => ((S.sleepy = 0), (S.bedLit = false)) },
  { has: (S) => S.lanes.some(Boolean), text: 'THE LIT TOP LANES. THEY WERE "CLUTTER".', run: (S) => S.lanes.fill(false) },
];
const TAKEOVER = 15; // seconds YESBOT runs the table by itself
const TAKEOVER_STEP = 3; // seconds between its improvements
const UNDO_WORKS = 0.85; // "no, undo that" works about this often
const ONLINE = 20; // seconds a new user stays online: the fuse
const RUSH = 15; // seconds of triple scoring when a user comes back while online
const BIG_SHOTS = ['ramp', 'center', 'orbitL', 'orbitR', 'scoop'];
const SHOT_NAME = { ramp: 'PUBLISH RAMP', center: 'LAUNCH RAMP', orbitL: 'LEFT ORBIT', orbitR: 'RIGHT ORBIT', scoop: 'PROMPT BOX' };
const ORDINAL = ['', 'FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH'];
const NIGHT = 20; // seconds of the unattended overnight run
const VISIT = 12; // seconds a visitor looks at the app before leaving
const RETURN = ONLINE; // seconds the first new user stays online after signing up; every user already there makes it 2 shorter (never under 12)
const APOLOGIES = 5; // seconds after a lost ball in which a flipper asks for an apology
export const MAX_X = 8; // the score multiplier never goes past this, whatever is running
const SAT_FREE = 5; // apps since the last user that cost nothing
const SAT_STEP = 0.02; // every app after that takes this much off what a ramp or orbit pays
const SAT_FLOOR = 0.4; // ... down to this
const PROMPT_IDLE = 14; // seconds a lit Prompt Box is left alone before YESBOT starts something by itself
const RETRY_TIME = 10; // seconds the Prompt Box offers a failed mode again: TRY AGAIN, SAME PROMPT
const ULTRA_BURN = 1.3; // tokens a second, for every ball in play in ULTRA MODE (the meter holds 100)
const ULTRA_JACKPOT = 8; // tokens a jackpot costs
const ULTRA_TOPUP = 40; // tokens the Prompt Box sells (the plan goes up)
const DOWNLOADS_EACH = 10; // every so many bumper hits a download turns out to be 'A USER?' (it was a crawler)
const BOYCOTTS = [40, 150, 400]; // reviews at which the anti-AI crowd organises
const TAG_TIME = 12; // seconds the offer to hide the "MADE WITH AI" tag stays open
const TAG_HIDE = 15; // seconds it stays hidden
const JASON_SPINS = 10; // spins that read one word of the error in WHO IS THIS JASON? (a full orbit counts as 5)
const UPPER_Y = 6.9; // above this line a ball is on the upper table (bumpers, lanes, orbit tops)
const HELP_TIME = 14; // seconds the last real developer's offer to help stays open
const FRIDAY_HOLD = 0.6; // seconds both flippers must be held in the Prompt Box to SHIP ON FRIDAY

export function createGame(sim, hooks) {
  const S = {
    phase: 'attract', // attract | play | bonus | over
    score: 0, ball: 0, bonusX: 1, extraBall: false,
    ballSave: 0, saveArmed: false, skillLane: -1,
    lanes: [false, false, false, false],
    promptLit: false, mysteryLit: false, undo: true,
    mode: null, played: new Set(), completed: 0, choosing: null,
    locks: 0, ramps: 0, launches: 0, extraIn: 6, multiball: false, multiballs: 0,
    jackpot: 0, jackpots: 0, superLit: false, addBallLit: false,
    orbits: 0, orbitsToLock: 3, bumperTally: 0,
    combo: 0, comboTimer: 0,
    chain: { count: 0, left: 0, time: CHAIN_TIME, last: '', prev: '', name: '' }, again: 0, againLit: false, againHold: 0, againUsed: false,
    postUsed: false, launchList: { items: [], done: 0, total: 0 }, guide: null, quirk: { id: 'none', text: '', sub: '' },
    hurry: 0, hurryCalled: false, quota: 0,
    sleepy: 0, bedLit: false, overnight: 0, clock: '', morning: '',
    standups: [false, false, false, false, false, false], post: 0,
    bumperHits: 0, shots: 0, spins: 0,
    apps: 0, users: 0, userWho: [], lastApp: '', userLit: false, userLeft: 0, userIn: 8,
    signupLit: false, userBack: null, userWindow: VISIT, userSeq: 0, ballApps: 0, mult: 1,
    wizardAt: WIZARD_AT, wizardLeft: WIZARD_AT, wizards: 0, seen: new Set(),
    credits: 100, plan: 0, planName: PLANS[0][0], spent: 0, revenue: '$0', leak: '',
    gags: newGags(), apology: { n: 0, left: 0 }, speaker: { who: '', left: 0 },
    level: 0, levelName: LEVELS[0].name, levelNext: LEVELS[1].at, levelProgress: 0,
    tilt: false, tiltWarn: 0, pendingBalls: 0,
    bonusShown: 0, time: 0, ballTime: 0,
    rules: { ...RULES }, rewrites: [], broken: [], takeover: null, rush: null, balanced: 0,
    ratio: { value: null, text: 'NOT A NUMBER', balanced: false, rush: 0, paid: false },
    multMax: false, multCap: MAX_X, saturation: { value: 1, idle: 0, low: false, text: '100%' },
    friday: false, fridayLit: false, fridayHold: 0, fridayUsed: false,
    help: { lit: false, left: 0, time: HELP_TIME, used: false }, headline: '', paused: false,
    tokens: 100, ultra: null, news: { main: '', sub: '', left: 0 }, retry: null, downloads: 0, bumperValue: 8000,
    reviews: 0, reviewsLabel: 'NO REVIEWS YET', tag: { lit: false, left: 0, time: TAG_TIME, hidden: 0, hideTime: TAG_HIDE, shots: 0 },
    upperWindow: 0, lastPlungePower: 0, magnet: { armed: true, cooldown: 0, grabs: 0 },
    lit: {},
    stats: newStats(),
  };
  // Older names that the picture still reads until it is redrawn (see the notes in sim.js).
  Object.defineProperty(S, 'caffeine', { get: () => (S.bedLit ? 100 : S.sleepy) });
  Object.defineProperty(S, 'frenzy', { get: () => S.overnight });

  const timers = [];
  const still = new Map();
  const bags = new Map();
  let quipCooldown = 0;
  let attractTimer = 1;
  let attractIndex = 0;
  let scoopT = 0; // seconds until the Prompt Box kicks its ball out
  let scoopHeld = 0; // how long a ball has been sitting in it (safety net)
  let hammockT = 0; // the same for the hammock
  let hammockHeld = 0;
  let nightTick = 0;
  let zeroUsers = 0; // seconds played without a single user
  let lastCallback = '';
  let busy = 0; // seconds the display is taken by something that matters
  const bits = []; // lines of the other voices, waiting for a quiet moment
  let bitWait = 0;
  let ballLeft = []; // users who left during this ball, for the receipt
  let overAt = 0; // S.time when the game ended, for skipRecap
  let ballUsers = 0; // users gained during this ball
  let listGuide = null; // the next open item of TODAY'S LAUNCH, as { shot, text, hint }
  let fridayOpen = false; // the ball sits in the Prompt Box and SHIP ON FRIDAY is on offer
  let fridayArmed = false; // ... and the flippers have been let go since it got there
  let fridayExtra = 0; // what shipping on Friday has added on this ball
  let watchWait = 0; // seconds until the last real developer may react again
  let promptIdle = 0; // seconds the lit Prompt Box has been left alone
  let finaleIdle = 0; // seconds the finale has been waiting at the Prompt Box

  // what the running gags remember through a whole game
  function newGags() {
    return { mum: false, mumCallDue: false, mumVisits: 0, cents: 0, apiKeyLeaks: 0, databasesDeleted: 0, pmAt: 0,
      yes: 0, takeoverDue: false, paid: false, payAt: 4, pmShare: false, firstApp: '', usedApp: '', usedBy: '', balancedSaid: false, satSaid: 0, ignoredSaid: false,
      pickIn: 2, lastModel: '', lastGood: '', saved: 0, boycotts: 0, ultraResult: '', tokensOut: 0, gta: 0 };
  }
  function newStats() {
    return {
      drains: 0, via: { left: 0, right: 0, center: 0 }, lastVia: '', sameVia: 0, undoUsed: 0, saves: 0,
      chains: 0, bestChain: 0, chainSteps: 0, postSaves: 0, agains: 0, listItems: 0, lists: 0,
      naps: 0, nights: 0, bumpers: 0, apologies: 0, ignored: 0, tilts: 0, modesWon: 0, modesFailed: 0, jackpots: 0, promotions: 0,
      better: 0, fixes: 0, accepts: 0, visitorsLost: 0, nags: 0, databases: 0,
      wizards: 0, kept: 0, churned: 0, upgrades: 0, asked: 0, unread: 0, undoFails: 0, signups: 0, facts: 0,
      rewrites: 0, found: 0, repairs: 0, brokenHits: 0, broke: 0, takeovers: 0, takeoverUndos: 0, takeoverRides: 0, takeoverLost: 0,
      rushes: 0, keptTicks: 0, scared: 0, paid: 0,
      fridays: 0, fridayExtra: 0, helpOffers: 0, helped: 0, helpIgnored: 0, watched: 0, maxX: 0, lowestValue: 100,
      autoModes: 0, autoFinales: 0, ultras: 0, tokensOut: 0, tokensBought: 0, laidOff: 0, retries: 0, retryWins: 0, autoTicks: 0, modelsCheap: 0, modelsGood: 0, modelsOther: 0,
      crawlers: 0, valueFromDownloads: 0, boycotts: 0, tagHidden: 0, tagWorn: 0, tagFound: 0, news: 0, lostBallWins: 0,
      crossShips: 0, hallucinations: 0,
    };
  }

  // A shuffle bag per pool: every entry comes up once before any repeats, and
  // the first of a new round is never the last of the previous one.
  function draw(key, n) {
    if (n <= 1) return 0;
    let bag = bags.get(key);
    if (!bag || bag.n !== n) bags.set(key, (bag = { n, left: [], last: -1 }));
    if (!bag.left.length) {
      for (let i = 0; i < n; i++) bag.left.push(i);
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag.left[i], bag.left[j]] = [bag.left[j], bag.left[i]];
      }
      if (bag.left[n - 1] === bag.last) [bag.left[0], bag.left[n - 1]] = [bag.left[n - 1], bag.left[0]];
    }
    return (bag.last = bag.left.pop());
  }
  const pick = (list) => list[draw(list, list.length)];
  const after = (t, fn) => timers.push({ t, fn });
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  // the first finale takes WIZARD_AT modes; every finale played asks for one more the next time round
  const wizardAt = () => Math.min(MODES.length, WIZARD_AT + S.wizards);
  const wizardReady = () => S.played.size >= wizardAt() && !S.mode;
  // ONE score multiplier, and its parts add up instead of multiplying each other: the rank, a quarter for every user
  // (the rare resource), +2 while a user is online (the rush) and +2 in the finale. It never goes past MAX_X.
  const baseX = () => LEVELS[S.level].mult + 0.25 * S.users;
  const tempX = () => (S.rush ? 2 : 0) + (S.mode?.wizard ? 2 : 0);
  const lm = () => Math.min(MAX_X, baseX() + tempX());
  const multText = () => (baseX() + tempX() >= MAX_X ? `MAX X${MAX_X}` : `X${lm()}`);
  const money = (cents) => (cents === 0 ? '$0' : `${cents < 0 ? '-' : ''}$${(Math.abs(cents) / 100).toFixed(2)}`);
  const recorded = (cue) => (hooks.voiceCount ? hooks.voiceCount(cue) : 0);

  function say(main, sub = '', seconds = 2.2, pri = 1, fx = '', who = '') {
    if (/ABSOLUTELY RIGHT|APOLOG|MY MISTAKE|SORRY/.test(`${main} ${sub}`)) S.stats.apologies++;
    // a message stays up at least as long as it takes to read it, however short the caller asked for
    // (the rules' own pacing, `busy`, keeps the asked-for time so voice bits and mode timings do not drift)
    if (pri >= 2) busy = Math.max(busy, seconds);
    seconds = Math.max(seconds, readSeconds(main, sub));
    S.speaker.who = who;
    S.speaker.left = who ? seconds : 0;
    hooks.say(main, sub, seconds, pri, fx, who);
  }
  // A line of one of the other voices (SPEAKERS). It waits for a quiet moment on the display.
  function bit(who, cue, index, fill) {
    const entry = SPEAKERS[cue][index];
    // one unread report at a time is plenty; the people get through first
    // (the handmade dev is in no hurry: he only speaks when the queue is short, and after the others)
    if (!entry || bits.length > (who === 'handmade' ? 1 : 4) || (who === 'ci' && bits.some((b) => b.who === 'ci'))) return;
    const b = { who, cue, index, main: `${TAG[who]}${entry[0]}`, sub: fill ? fill(entry[1]) : entry[1] };
    if (who === 'ci' || who === 'handmade') bits.push(b);
    else bits.splice(bits.findLastIndex((x) => x.who !== 'ci' && x.who !== 'handmade') + 1, 0, b);
  }
  function speakBit(b, seconds = 2.8, pri = 2) {
    say(b.main, b.sub, seconds, pri, '', b.who);
    hooks.voice(b.cue, pri, b.index);
  }

  // A spoken line without a caption. Lines of a cue come in shuffled order;
  // retired lines are skipped.
  function voice(cue, pri = 1, chance = 1) {
    if (Math.random() > chance) return false;
    const n = recorded(cue);
    if (!n) return hooks.voice(cue, pri, undefined);
    const ok = [];
    for (let i = 0; i < n; i++) if (!RETIRED[cue]?.includes(i) && !EXACT_ONLY[cue]?.includes(i)) ok.push(i);
    if (!ok.length) return false;
    return hooks.voice(cue, pri, ok[draw(`vo:${cue}`, ok.length)]);
  }

  // One exact recorded line whose words are already on the display (a model's answer, the soft launch).
  // Returns false while it is not recorded, so the caller can fall back to a general line.
  function exactLine(cue, index, pri = 3) {
    if (index < 0 || index >= recorded(cue)) return false;
    return hooks.voice(cue, pri, index);
  }

  // A line that is spoken and shown: returns the caption and starts the voice
  // for exactly that line. Lines that are not recorded yet come up as text only.
  function line(cue, pri = 1, voiceChance = 1) {
    const list = LINES[cue];
    const n = hooks.voiceCount ? hooks.voiceCount(cue) : list.length;
    const voiced = [];
    const silent = [];
    list.forEach((text, i) => text && (i < n ? voiced : silent).push(i));
    const speak = Math.random() <= voiceChance;
    let i;
    if (!speak) {
      const all = [...voiced, ...silent];
      i = all[draw(`${cue}:all`, all.length)];
    } else if (voiced.length && (!silent.length || Math.random() < 0.55)) i = voiced[draw(`${cue}:voiced`, voiced.length)];
    else i = silent[draw(`${cue}:text`, silent.length)];
    if (speak && i < n) hooks.voice(cue, pri, i);
    return list[i];
  }

  // Small switch scores (ranked = false) are worth what they say, plus the temporary bonus: X3 in a rush.
  // Awards (ranked = true, see award()) get the whole multiplier. Either way the total stops at MAX_X.
  function add(points, ranked = false) {
    const steady = ranked ? baseX() : 1;
    const p = Math.round(points * Math.min(MAX_X, steady + tempX()));
    S.score += p;
    // while YESBOT runs the table, its multiplier is paid out at the end (or when it is undone), not now.
    // Its pot is a thing of its own: it is counted without the rush or the finale, so the two never multiply each other.
    if (S.takeover) S.takeover.pot += Math.round(points * Math.min(MAX_X, steady)) * (S.takeover.mult - 1);
    return p;
  }
  const award = (points) => add(points, true);

  // The stranger systems (rules rewritten, shots broken, YESBOT taking over, shipping on Friday) wait until the
  // player has seen the basics: the second ball, or one mode won.
  const seasoned = () => S.ball >= 2 || S.stats.modesWon >= 1;

  // ---------- app saturation: the world is full of your apps ----------
  // Every app shipped since the last real user makes a ramp or an orbit pay a little less (after a few free ones,
  // down to a floor). Catching a user, or keeping one, makes the apps worth something again.
  function syncSaturation() {
    const sat = S.saturation;
    sat.value = Math.round(Math.max(SAT_FLOOR, Math.min(1, 1 - SAT_STEP * Math.max(0, sat.idle - SAT_FREE))) * 100) / 100;
    sat.low = sat.value < 0.75;
    sat.text = `${Math.round(sat.value * 100)}%`;
    S.stats.lowestValue = Math.min(S.stats.lowestValue, Math.round(sat.value * 100));
  }
  function saturate(n) {
    const sat = S.saturation;
    const was = sat.value;
    sat.idle += n;
    syncSaturation();
    const fill = (text) => text.replace('{v}', sat.text);
    if (was >= 0.8 && sat.value < 0.8 && S.gags.satSaid < 1) {
      S.gags.satSaid = 1;
      bit('pm', 'pm_value', 0, fill);
    } else if (was > SAT_FLOOR && sat.value <= SAT_FLOOR && S.gags.satSaid < 2) {
      S.gags.satSaid = 2;
      bit('pm', 'pm_value', 1, fill);
    }
  }
  // somebody is actually using one: returns what to add to the line on the display
  function freshApps() {
    const was = S.saturation.value;
    S.saturation.idle = 0;
    S.gags.satSaid = 0;
    syncSaturation();
    return was < 1 ? `  APP VALUE BACK TO 100% (IT WAS ${Math.round(was * 100)}%).` : '';
  }

  // ---------- the last real developer watches ----------
  // One dry caption when a disaster happens, never two close together.
  function watch(key) {
    if (watchWait > 0 || S.phase !== 'play') return;
    const ids = WATCH[key];
    watchWait = 14;
    S.stats.watched++;
    bit('reviewer', 'reviewer_watch', ids[draw(`watch:${key}`, ids.length)]);
  }
  // Once a ball he offers to help: the left inlane is lit for a while. Taking it pays little and quietly
  // puts one thing right. Not taking it is remembered in the recap.
  function offerHelp() {
    const h = S.help;
    h.used = h.lit = true;
    h.left = h.time = HELP_TIME;
    S.stats.helpOffers++;
    quipCooldown = 3;
    const [main, sub] = SPEAKERS.reviewer_watch[WATCH.offer[0]];
    say(main, sub, 2.8, 2, '', 'reviewer');
    hooks.voice('reviewer_watch', 2, WATCH.offer[0]);
    hooks.sfx('lane');
  }
  function takeHelp() {
    S.help.lit = false;
    S.stats.helped++;
    const got = add(5000);
    // quietly: one broken shot works again, or the secret comes off the website, or the undo is plugged back in
    if (S.broken.length) S.broken.shift();
    else if (S.leak) S.leak = '';
    else if (!S.undo) S.undo = true;
    const i = WATCH.helped[draw('watch:helped', WATCH.helped.length)];
    const [main, sub] = SPEAKERS.reviewer_watch[i];
    quipCooldown = 3;
    say(main, `${sub}  +${fmt(got)}`, 2.8, 2, '', 'reviewer');
    hooks.voice('reviewer_watch', 2, i);
    hooks.sfx('bank');
  }

  // ---------- SHIP ON FRIDAY: the one gamble the player chooses ----------
  // Hold both flippers while the ball sits in the Prompt Box. For the rest of this ball ramps and orbits pay
  // double, and there is no ball save and no safety net. Once a ball.
  const fridayOffered = () => !S.friday && !S.fridayUsed && seasoned() && !S.multiball && !S.mode?.wizard && !S.takeover && !S.tilt && S.phase === 'play';
  function shipOnFriday() {
    S.friday = S.fridayUsed = true;
    S.fridayLit = fridayOpen = false;
    S.fridayHold = 0;
    fridayExtra = 0;
    S.ballSave = 0;
    S.saveArmed = false;
    S.post = 0;
    sim.setPost(false);
    S.stats.fridays++;
    say('SHIP ON FRIDAY', 'AT 4:59 PM. RAMPS AND ORBITS PAY DOUBLE UNTIL THIS BALL IS LOST. NO BALL SAVE. NO SAFETY NET. WHAT COULD GO WRONG.', 3.4, 4, 'alarm');
    hooks.sfx('modeStart', 'friday');
    voice('ship_friday', 4);
    hooks.show('mode');
    scoopT = Math.max(scoopT, 2.4);
    watchWait = 0;
    watch('friday');
  }

  // ---------- YESBOT rewrites the rules ----------
  // One rule of the table changes. loud = it says which (when it takes over); otherwise the player has to find out by playing.
  function rewriteRule(loud = false) {
    const pool = REWRITES.filter((w) => !S.rewrites.some((x) => x.kind === w.kind) && (loud || !w.loud));
    if (!pool.length) return null;
    const w = pool[Math.floor(Math.random() * pool.length)];
    w.run(S.rules);
    const entry = { id: w.id, kind: w.kind, text: w.text, found: loud };
    S.rewrites.push(entry);
    S.stats.rewrites++;
    return entry;
  }
  // a switch whose rule was quietly rewritten is hit for the first time: so that is what it changed
  function found(kind) {
    if (!S.rewrites.length) return;
    const entry = S.rewrites.find((x) => x.kind === kind && !x.found);
    if (!entry) return;
    entry.found = true;
    S.stats.found++;
    const got = award(10000);
    say('SO THAT IS WHAT IT CHANGED', `${entry.text}  +${fmt(got)} FOR NOTICING`, 2.6, 2, 'burst');
    hooks.sfx('bank');
    watch('found');
  }

  // YESBOT TAKES OVER: it improves the table by itself for a while. Every score is multiplied, the multiplier
  // rises with every improvement and is paid at the end. Left alone to the end it also tidies up (deletes something
  // of yours). The Prompt Box says "no, undo that": paid at once, nothing deleted. That works most of the time.
  function startTakeover() {
    // one thing at a time: not while a visitor or a new user is on the table either
    if (S.takeover || S.mode || S.multiball || S.overnight > 0 || S.choosing || S.rush || S.userLit || S.phase !== 'play' || S.tilt) return false;
    S.takeover = { left: TAKEOVER, time: TAKEOVER, mult: 2, pot: 0, step: TAKEOVER_STEP, n: 0, last: '', asking: 0, tries: 0,
      saved: { rules: { ...S.rules }, rewrites: S.rewrites.map((x) => ({ ...x })) } };
    S.magnet.armed = true;
    S.stats.takeovers++;
    say(`${AI_NAME} TAKES OVER`, 'ALL SCORES X2 AND RISING, PAID AT THE END. THEN IT TIDIES UP. PROMPT BOX: "NO, UNDO THAT".', 3.6, 4, 'alarm');
    hooks.sfx('modeStart', 'takeover');
    voice('takeover', 4);
    hooks.show('mode');
    watch('takeover');
    return true;
  }
  function takeoverStep() {
    const tk = S.takeover;
    tk.n++;
    tk.mult = Math.min(3, tk.mult + 0.5);
    let text = '';
    if (tk.n % 2 === 1) text = rewriteRule(true)?.text || '';
    if (!text) {
      // ... and every other time it reaches into the table itself
      const up = sim.drops.filter((d) => !d.down);
      const bank = [[0, 1, 2], [3, 4, 5]].find((ids) => ids.filter((i) => !S.standups[i]).length >= 2);
      const options = [];
      if (up.length >= 2) options.push(() => (sim.setDrop(up[0].id, true), 'IT KNOCKED DOWN A SHIP IT TARGET FOR YOU. IT IS VERY PROUD.'));
      if (bank) options.push(() => ((S.standups[bank.find((i) => !S.standups[i])] = true), 'IT TICKED A LETTER ON THE WALL. IT SAID YES ON YOUR BEHALF.'));
      if (!S.bedLit && S.sleepy < 70) options.push(() => (sleepier(25), 'IT MOVED BEDTIME FORWARD. IT SAYS YOU LOOK TIRED.'));
      options.push(() => 'IT CHANGED 400 FILES. THE TABLE LOOKS THE SAME.');
      text = options[Math.floor(Math.random() * options.length)]();
    }
    tk.last = text;
    say(`"I IMPROVED IT!"  X${tk.mult}`, `${text}  WAITING TO BE PAID: ${fmt(tk.pot)}`, 2.4, 2, '', 'ai');
    hooks.sfx('accept');
  }
  // how: 'done' = left alone to the end, 'undo' = undone at the Prompt Box, 'lost' = the ball went first
  function endTakeover(how) {
    const tk = S.takeover;
    if (!tk) return 0;
    S.takeover = null;
    S.rules = tk.saved.rules;
    S.rewrites = tk.saved.rewrites;
    const pot = Math.round(tk.pot);
    if (how === 'lost') {
      S.stats.takeoverLost++;
      ballLeft.push([`${AI_NAME} WAS NOT FINISHED`, `ITS CHANGES WERE NOT SAVED. ${fmt(pot)} POINTS OF IMPROVEMENTS: GONE.`]);
      return 0;
    }
    S.score += pot;
    if (how === 'undo') {
      S.stats.takeoverUndos++;
      say('UNDONE', `IT PUT EVERYTHING BACK. ALMOST EVERYTHING. +${fmt(pot)} FOR THE PART THAT WORKED.`, 3, 4, 'burst');
      voice('takeover_undo', 4);
      hooks.sfx('modeDone');
      hooks.show('bank');
      watch('undone');
      return pot;
    }
    S.stats.takeoverRides++;
    const order = TIDIED.map((_, i) => i).sort(() => Math.random() - 0.5);
    const tidy = order.map((i) => TIDIED[i]).find((x) => x.has(S));
    tidy?.run(S);
    say(`${AI_NAME} IS DONE: +${fmt(pot)}`, tidy ? `THEN IT TIDIED UP. IT DELETED ${tidy.text}` : 'THEN IT TIDIED UP. IT FOUND NOTHING TO DELETE. IT SEEMS DISAPPOINTED.', 3.6, 4, 'burst');
    voice('takeover_done', 4);
    hooks.sfx('modeDone');
    hooks.show('jackpot');
    watch('rode');
    return pot;
  }
  // the Prompt Box during a takeover. Returns how long the box holds the ball.
  function undoTakeover() {
    const tk = S.takeover;
    tk.tries++;
    tk.asking = 1.3;
    say('"NO, UNDO THAT"', '"SURE!"', 1.3, 4, 'roll');
    hooks.sfx('mystery');
    const works = Math.random() < UNDO_WORKS;
    after(1.3, () => {
      if (S.takeover !== tk || S.phase !== 'play') return;
      if (works) return void endTakeover('undo');
      S.stats.undoFails++;
      tk.left += 5;
      say('UNDO FAILED', `"THAT CANNOT BE UNDONE. BUT I DID SOMETHING ELSE!"  IT KEEPS GOING. X${tk.mult}. ASK AGAIN IF YOU DARE.`, 2.6, 4, 'alarm');
      voice('undo_failed', 3);
    });
    return 2.6;
  }

  // ---------- broken shots (FIX IT. NO, FIX IT PROPERLY.) ----------
  // A broken shot pays nothing and ships nothing until a letter on the walls turns it off and on again.
  function brokenShot(key) {
    if (!S.broken.includes(key)) return false;
    S.stats.brokenHits++;
    quipCooldown = 2;
    watch('broken');
    say(`THE ${SHOT_NAME[key]} IS BROKEN`, 'IT PAYS NOTHING. IT SAYS "FIXED". ANY LETTER ON THE WALLS REPAIRS IT.', 2, 1);
    hooks.sfx('modeFail');
    voice('shot_broken', 1, 0.4);
    return true;
  }
  function repairShot() {
    const key = S.broken.shift();
    if (!key) return false;
    S.stats.repairs++;
    const got = award(15000);
    const left = S.broken.length;
    say('TURNED IT OFF AND ON AGAIN', `THE ${SHOT_NAME[key]} WORKS. +${fmt(got)}  ${left ? `STILL BROKEN: THE ${S.broken.map((k) => SHOT_NAME[k]).join(' AND THE ')}.` : 'NOBODY TOUCH ANYTHING.'}`, 2.4, 2, 'burst');
    hooks.sfx('bank');
    voice('shot_repaired', 2);
    return true;
  }
  // every switch pays extra while the agents run overnight, and in ACCEPT ALL
  function switchHit() {
    if (S.overnight > 0) add(5000);
    if (S.mode?.id === 'accept') award(3000);
  }

  function quip(kind, chance = 1) {
    if (quipCooldown > 0 || Math.random() > chance) return;
    quipCooldown = 2.5;
    say(pick(QUIPS[kind]), '', 1.8, 0);
  }
  function spokenQuip(cue, chance = 1, voiceChance = 0.4) {
    if (quipCooldown > 0 || Math.random() > chance) return;
    quipCooldown = 2.5;
    say(line(cue, 0, voiceChance), '', 1.8, 0);
  }

  // ---------- apps shipped, users, rank ----------
  // the FOUNDER rank carries the user count in its name
  const rankName = (i) => (LEVELS[i].name.startsWith('FOUNDER') ? `FOUNDER (${S.users} ${S.users === 1 ? 'USER' : 'USERS'})` : LEVELS[i].name);
  function syncLevel() {
    const next = LEVELS[S.level + 1];
    S.levelName = rankName(S.level);
    S.levelNext = next ? next.at : null;
    S.levelProgress = next ? (S.apps - LEVELS[S.level].at) / (next.at - LEVELS[S.level].at) : 1;
    S.mult = lm();
    S.multMax = baseX() + tempX() >= MAX_X;
    S.revenue = money(S.gags.cents);
    S.wizardAt = wizardAt();
    S.wizardLeft = Math.max(0, S.wizardAt - S.played.size);
  }
  // "USERS: 3 (2 OF THEM YOU)"
  function usersLabel() {
    if (!S.users) return 'USERS: 0';
    const me = S.userWho.filter((u) => u.me).length;
    if (S.users === 1) return `USERS: 1 (${S.userWho[0]?.who || 'YOU'})`;
    if (me === S.users) return `USERS: ${S.users} (${S.users === 2 ? 'BOTH' : 'ALL'} OF THEM YOU)`;
    if (me > 0) return `USERS: ${S.users} (${me} OF THEM YOU)`;
    return `USERS: ${S.users} (NONE OF THEM PAYING)`;
  }

  // every shipped app gets a name: half from the list, half assembled on the spot
  function appName() {
    if (S.quirk.id === 'todo') return pick(QUIPS.todo);
    const r = Math.random();
    if (r < 0.5) return pick(QUIPS.apps);
    if (r < 0.7) return `UBER FOR ${pick(QUIPS.appFor)}`;
    if (r < 0.9) return `A ${pick(QUIPS.appKind)} APP BUT FOR ${pick(QUIPS.appWho)}`;
    return `${pick(QUIPS.appThing)} ${pick(QUIPS.appTwist)}`;
  }

  // Ship n apps. Everything of note in this game ships an app; nothing brings a user.
  function ship(n = 1) {
    const before = S.apps;
    for (let i = 0; i < n; i++) {
      S.apps++;
      S.ballApps++;
      S.lastApp = appName();
      S.gags.firstApp ||= S.lastApp;
    }
    saturate(n);
    reviewsFor(n, before);
    if (S.ballApps >= 5 && ballUsers === 0) listDone('ship5');
    // 25 apps and not one user: the ratio starts to bend the rules. The project manager shares the link personally,
    // so the next click comes almost at once and that visitor stays longer.
    if (before < 25 && S.apps >= 25 && S.users === 0 && !S.gags.pmShare) {
      S.gags.pmShare = true;
      S.userIn = Math.min(S.userIn, 2);
      after(1.7, () => {
        if (S.phase !== 'play' || S.users !== 0) return;
        say('I SHARED YOUR LINK MYSELF', `${S.apps} APPS, NOBODY IN THEM. THE NEXT VISITOR STAYS 6 SECONDS LONGER. EITHER ORBIT: SIGN-UP PAGE.`, 3, 2, '', 'pm');
        voice('pm_share', 3);
      });
    }
    // every so many apps somebody clicks the link. They only become a visitor if the
    // player shows them the sign-up page (either orbit), so nobody signs up by accident.
    if (!S.userLit && !S.signupLit && !S.userBack && (S.userIn -= n) <= 0) {
      S.signupLit = true;
      after(1.3, () => {
        if (S.phase !== 'play' || !S.signupLit) return;
        say('SOMEBODY CLICKED YOUR LINK', S.gags.pmShare && S.users === 0 ? 'THE PM SENT IT TO EVERYONE THEY KNOW. THAT IS ONE PERSON. EITHER ORBIT: THE SIGN-UP PAGE.' : 'SHOOT EITHER ORBIT TO SHOW THEM THE SIGN-UP PAGE', 2.6, 2, 'alarm');
        voice('signup_lit', 2);
      });
    }
    // the CI bot files a fact on every tenth app. Nobody reads it.
    if (Math.floor(S.apps / 10) > Math.floor(before / 10)) {
      S.stats.facts++;
      bit('ci', 'ci_fact', S.gags.apiKeyLeaks && S.stats.facts === 2 ? 4 : draw('ci_fact', SPEAKERS.ci_fact.length));
    }
    // the project manager counts too
    [25, 50, 100].forEach((at, i) => {
      if (before < at && S.apps >= at && S.users <= (i ? 1 : 0)) bit('pm', 'pm_users', i);
    });
    while (LEVELS[S.level + 1] && S.apps >= LEVELS[S.level + 1].at) {
      S.level++;
      S.stats.promotions++;
      const level = LEVELS[S.level];
      const index = S.level;
      // a beat later, so it does not talk over the shot that earned it
      after(1.5, () => {
        if (S.phase !== 'play') return;
        say(`NEW RANK: ${rankName(index)}`, level.quip, 3, 3, 'burst');
        hooks.sfx('extraBall');
        voice(`rank_${index}`, 3);
        hooks.show('bank');
        bit('pm', 'pm_rank', index - 1);
      });
    }
    syncLevel();
  }

  // ---------- the anti-AI crowd: reviews, boycotts, the "MADE WITH AI" tag, the handmade dev ----------
  // The hero finally has an audience, and it is against him. Reviews pile up with the apps (nobody has played them).
  // Angry attention still counts: a boycott pays, brings the next click closer and puts the tag on offer.
  function syncReviews() {
    S.reviewsLabel = !S.reviews ? 'NO REVIEWS YET' : S.users === 0 ? 'MOSTLY NEGATIVE (NOBODY HAS PLAYED IT)'
      : `MOSTLY NEGATIVE (${S.users} PLAYED IT)`;
  }
  function reviewsFor(n, before) {
    if (S.apps < 6) return;
    const was = S.reviews;
    for (let i = 0; i < n; i++) S.reviews += 2 + Math.floor(Math.random() * 6);
    syncReviews();
    const i = BOYCOTTS.findIndex((at) => was < at && S.reviews >= at);
    if (i >= 0 && before < S.apps) after(2.2, () => boycott(i));
  }
  function boycott(i) {
    if (S.phase !== 'play' || S.tilt) return;
    S.stats.boycotts++;
    S.gags.boycotts++;
    const got = award(75000);
    // the best marketing the hero ever had: the next click on the link is close
    S.userIn = Math.min(S.userIn, 2);
    say('A BOYCOTT!', `THAT IS FOURTEEN PEOPLE WHO KNOW YOUR NAME. +${fmt(got)}  REVIEWS: ${fmt(S.reviews)}. USERS: ${S.users}.  ${pick(QUIPS.slop)}`, 3.4, 3, 'alarm');
    hooks.sfx('modeStart', 'boycott');
    voice('boycott', 3);
    hooks.show('bank');
    bit('handmade', 'handmade', Math.min(S.gags.boycotts - 1, 3));
    // hide the tag or wear it: the offer is open for a moment at the right inlane
    if (S.tag.hidden <= 0) {
      S.tag.lit = true;
      S.tag.left = S.tag.time = TAG_TIME;
    }
  }
  function hideTag() {
    const tag = S.tag;
    tag.lit = false;
    tag.hidden = tag.hideTime = TAG_HIDE;
    tag.shots = 0;
    S.stats.tagHidden++;
    quipCooldown = 3;
    say('"MADE WITH AI" TAG: HIDDEN', `RAMPS AND ORBITS PAY DOUBLE FOR ${TAG_HIDE} SECONDS. UNLESS SOMEBODY ZOOMS IN ON THE HANDS.`, 2.8, 3, 'alarm');
    hooks.sfx('accept');
    voice('tag_hidden', 3);
  }
  // a shot was made while the tag was hidden: from the second one on, somebody may zoom in
  function tagRisk() {
    const tag = S.tag;
    if (tag.hidden <= 0 || ++tag.shots < 2 || Math.random() > 0.3) return;
    tag.hidden = 0;
    S.stats.tagFound++;
    S.reviews += 66;
    syncReviews();
    saturate(5);
    after(1.9, () => {
      if (S.phase !== 'play') return;
      say('SOMEBODY ZOOMED IN ON THE HANDS', `THE CAPSULE ART HAS SEVEN FINGERS. +66 REVIEWS. APP VALUE ${S.saturation.text}. THEY HAVE A POINT.`, 3, 3, 'alarm');
      hooks.sfx('modeFail');
      voice('tag_found', 3);
      bit('handmade', 'handmade', 5);
    });
  }

  // ---------- WHAT SHIPPED THIS WEEK ----------
  // one line of model news: between balls, and as an ASK YESBOT answer. Returns it as one sentence.
  function news(seconds = 3) {
    const index = draw(NEWS, NEWS.length);
    const [main, sub] = NEWS[index];
    S.news = { main, sub, left: seconds, index };
    S.stats.news++;
    return `${main}. ${sub}`;
  }

  // ---------- THE MODEL PICKER ----------
  // Three models on the menu at the Prompt Box: one of the two good ones (it costs credits and does the job) and two
  // cheap ones (nearly free, confidently useless). The first on the list is always a cheap one, so doing nothing
  // picks by price. Asking the two good ones in turn pays double: each blames the other's code.
  function openModels() {
    const cheap = [...MODELS.filter((m) => !m.good)].sort(() => Math.random() - 0.5).slice(0, 2);
    const goods = MODELS.filter((m) => m.good);
    const good = goods.find((m) => S.gags.lastGood && m.id !== S.gags.lastGood) || goods[Math.floor(Math.random() * goods.length)];
    const order = Math.random() < 0.5 ? [cheap[0], good, cheap[1]] : [cheap[0], cheap[1], good];
    S.choosing = { kind: 'model', options: order.map((m) => m.id), prompts: order.map((m) => `${m.name}  ${m.price}`), index: 0, before: 0, sinceStep: 9, left: 5, time: 5, touched: false };
    showChoice();
    hooks.sfx('mystery');
    voice('model_pick', 2);
  }
  function pickModel(ch) {
    const m = MODELS.find((x) => x.id === ch.options[ch.touched ? ch.index : 0]);
    const g = S.gags;
    if (!m.good) {
      S.stats.modelsCheap++;
      g.saved += 40;
      g.lastModel = 'cheap';
      // the app this prompt shipped is gone again
      S.apps = Math.max(0, S.apps - 1);
      syncLevel();
      const got = add(404);
      // some cheap models have a second answer; the display and the voice always say the same one
      const alt = MODEL_ALT[m.id] && MODEL_ALT[m.id].i < recorded('model_alt') && Math.random() < 0.5 ? MODEL_ALT[m.id] : null;
      say(`${m.name} ANSWERED`, `${ch.touched ? '' : 'YOU PICKED BY PRICE. '}${alt ? alt.says : m.says}  SAVED $0.40. LOST THE APP. APPS: ${S.apps}. +${fmt(got)}`, 3, 4, 'roll');
      hooks.sfx('modeFail');
      if (alt) exactLine('model_alt', alt.i);
      else if (!exactLine('model_says', MODELS.indexOf(m))) voice('model_cheap', 3);
      scoopT = 2.8;
      return;
    }
    const back = g.lastModel === 'cheap';
    const other = !!g.lastGood && g.lastGood !== m.id;
    S.stats.modelsGood++;
    if (other) S.stats.modelsOther++;
    g.lastModel = 'good';
    g.lastGood = m.id;
    spend(35);
    const got = award(60000 * (other ? 2 : 1));
    // ... and it does the job: whatever is most wrong right now is put right
    let job;
    const open = S.launchList.items.find((it) => !it.done);
    if (S.broken.length) {
      S.broken = [];
      job = 'EVERY BROKEN SHOT WORKS AGAIN.';
    } else if (S.mode && !S.mode.wizard) {
      // in a mode it does a piece of the mode for you, and the clock gets ten seconds back
      const mode = S.mode;
      mode.left = Math.min(mode.time, mode.left + 10);
      mode.hits = Math.min(mode.goal - 1, mode.hits + 1);
      job = `IT DID A PIECE OF ${mode.name} FOR YOU: ${mode.hits}/${mode.goal}. +10 SECONDS.`;
    } else if (open && S.phase === 'play') {
      listDone(open.id, 3.1);
      job = `IT DID "${open.text}" FOR YOU. PROPERLY.`;
    } else {
      S.bonusX = Math.min(6, S.bonusX + 1);
      job = `BONUS X${S.bonusX}.`;
    }
    say(`${m.name} DID THE JOB`, `${back ? 'WELCOME BACK. WE SAW EVERYTHING. ' : ''}${other ? 'YOU ASKED THE OTHER ONE: IT BLAMES THE FIRST ONE\'S CODE. DOUBLE. ' : ''}${m.says}  +${fmt(got)}  ${job}  CREDITS ${Math.max(0, Math.round(S.credits))}%`, 3, 4, 'burst');
    hooks.sfx('bank');
    if (!exactLine('model_says', MODELS.indexOf(m))) voice('model_good', 3);
    // the two good ones taken in turn: the last real developer has seen this before
    if (other) after(3, () => S.phase === 'play' && exactLine('model_other', 0, 2));
    hooks.show('bank');
    scoopT = 2.8;
  }

  // ---------- ULTRA MODE: multiball burns tokens ----------
  // Every extra ball is an agent, and agents burn tokens: faster with every ball in play, and every jackpot takes
  // a slice. At zero ULTRA MODE ends itself; the balls that are left play on as ordinary balls (nobody is paying them).
  function ultraReceipt(all) {
    const u = S.ultra;
    if (!u) return '';
    S.gags.ultraResult = pick(QUIPS.ultra);
    return `AGENTS: ${u.peak}  TOKENS USED: ${all ? 'ALL OF THEM' : `${Math.round(u.used)}%`}  RESULT: ${S.gags.ultraResult}.`;
  }
  function outOfTokens() {
    const receipt = ultraReceipt(true);
    S.tokens = 0;
    S.stats.tokensOut++;
    S.gags.tokensOut++;
    S.ultra = null;
    endMultiball();
    say('OUT OF TOKENS', 'THAT WAS PROMPT TWO. ULTRA MODE IS OVER. THE AGENTS ARE STILL ON THE TABLE. NOBODY IS PAYING THEM.', 3, 4, 'alarm');
    hooks.sfx('modeFail');
    voice('out_of_tokens', 4);
    hooks.show('drain');
    hooks.sfx('music', musicFor());
    after(3, () => S.phase === 'play' && say('ULTRA MODE: THE RECEIPT', receipt, 3, 3));
  }
  function buyTokens() {
    const [plan, price] = nextPlan();
    S.ultra.bought++;
    S.stats.tokensBought++;
    // every top-up of the same run buys less: 40, 25, 18...
    S.tokens = Math.min(100, S.tokens + Math.round(ULTRA_TOPUP / (1 + 0.6 * (S.ultra.bought - 1))));
    say('BOUGHT MORE TOKENS', `PLAN: ${plan}, $${fmt(price)} A MONTH. ${PLAN_NOTE[plan] || 'YOU DID NOT READ THE PRICE.'}  TOKENS ${Math.round(S.tokens)}%`, 2.4, 3, 'burst');
    hooks.sfx('ballSave');
    voice('plan_upgraded', 2, 0.6);
  }

  // Either orbit is the sign-up page: now the visitor is really looking, for a short while.
  function openSignup() {
    S.signupLit = false;
    S.userLit = true;
    S.userBack = null;
    S.userLeft = S.userWindow = VISIT + (S.quirk.id === 'mum' ? 6 : 0) + (S.gags.pmShare && S.users === 0 ? 6 : 0);
    S.stats.signups++;
    const extra = S.quirk.id === 'todo' ? award(20000) : 0;
    say('SOMEBODY IS LOOKING AT YOUR APP', `HIT THE REAL USER TARGET BEFORE THEY LEAVE${extra ? `  +${fmt(extra)}` : ''}`, 2.6, 3, 'alarm');
    voice('user_lit', 2);
    listDone('signup', 2.7);
  }

  // The payoff moment: a user. quiet = it came as a side effect (a mystery award, the morning after).
  function addUser(who, quiet = false) {
    const first = S.userSeq === 0;
    let u = who || USERS[Math.min(S.userSeq, USERS.length - 1 - Math.floor(Math.random() * 2))];
    // mum is already in there: she signs up a second time
    if (u.who === 'YOUR MUM' && S.userWho.some((x) => x.who === 'YOUR MUM')) {
      u = { who: 'YOUR MUM AGAIN', me: false, sub: 'SHE FORGOT HER PASSWORD AND MADE A NEW ACCOUNT.' };
    }
    // Once a game, to a player who keeps catching users, the impossible happens: a stranger pays.
    const paying = !quiet && !who && !S.gags.paid && S.userSeq + 1 >= S.gags.payAt;
    if (paying) u = { who: 'A STRANGER WHO PAID $1', me: false, sub: 'REVENUE: $1. FRAMING IT.' };
    S.userSeq++;
    S.users++;
    ballUsers++;
    const entry = { who: u.who, me: !!u.me, kept: quiet, ticks: 0 };
    S.userWho.push(entry);
    S.userLit = false;
    S.signupLit = false;
    S.userIn = (S.quirk.id === 'mum' ? 9 : 12) + S.users * 8;
    zeroUsers = 0;
    if (u.who === 'YOUR MUM') S.gags.mum = S.gags.mumCallDue = true;
    syncLevel();
    const got = award((quiet ? 100000 : first ? 500000 : 200000));
    if (quiet) return got;
    S.gags.cents += paying ? 100 : 1;
    const fresh = freshApps();
    if (!S.gags.usedApp) [S.gags.usedApp, S.gags.usedBy] = [S.lastApp || 'A TO-DO APP', u.who];
    syncLevel();
    // for three seconds the counter believes it: one app, one user
    S.balanced = 3;
    if (!S.gags.balancedSaid) {
      S.gags.balancedSaid = true;
      bit('ci', 'ci_balanced', 0, (text) => `${text} APPS PER USER: ${fmt(Math.round(S.apps / Math.max(1, S.users)))}.`);
    }
    let big = 0;
    if (paying) {
      S.gags.paid = true;
      S.stats.paid++;
      big = add(1000000);
      syncLevel();
      say('A STRANGER PAID $1', `+${fmt(got + big)}  REVENUE: ${S.revenue}. FRAMING IT. NOBODY KNOWS WHAT THEY THOUGHT THEY WERE BUYING.${fresh}`, 4, 5, 'burst');
      hooks.sfx('superJackpot');
      hooks.voice('user', 5, 2); // the one who reads code: "Someone is using it? On purpose?"
    } else {
      say(`USER ${S.users}: IT IS ${u.who}`, `+${fmt(got)}  ${u.sub || ''}${fresh}`, 3.6, 4, 'burst');
      hooks.sfx('user');
      voice(first ? 'user_first' : 'user', 4);
    }
    hooks.show('jackpot');
    // a paying customer is kept on the spot. Nobody would dare lose them.
    if (paying) {
      entry.kept = true;
      return got + big;
    }
    // ... and now the hard part. They are online, for a little while: the fuse is lit.
    S.userBack = entry;
    after(3.7, () => {
      if (S.phase !== 'play' || S.userBack !== entry) return;
      S.userLit = true;
      S.userLeft = S.userWindow = Math.max(12, RETURN - 2 * (S.users - 1));
      say(`${entry.who} IS ONLINE`, `${S.userWindow} SECONDS. EVERY SHOT PAYS WHILE THEY WATCH. REAL USER TARGET AGAIN KEEPS THEM. DO NOT LOSE THE BALL.`, 3, 2, 'alarm');
      voice('user_back_lit', 2);
    });
    return got + big;
  }
  // every shot made while a new user is still online pays, and pays more each time
  function watched() {
    const entry = S.userBack;
    if (!entry || !S.userLit) return '';
    entry.ticks++;
    S.stats.keptTicks++;
    const got = award(15000 * entry.ticks);
    return `  ${entry.who} SAW THAT: +${fmt(got)}`;
  }
  // the ball went (and was saved), or left through an outlane: a new user who saw that does not stay. Mum does not mind.
  function scare() {
    const entry = S.userBack;
    if (!entry || entry.who.startsWith('YOUR MUM')) return;
    S.stats.scared++;
    loseUser(true, 'THEY SAW THE BALL GO. "IS IT SUPPOSED TO DO THAT?"');
    const text = ballLeft.at(-1);
    after(2.1, () => {
      if (S.phase !== 'play') return;
      say(text[0], text[1], 2.8, 2);
      voice('user_gone', 2, 0.7);
    });
  }
  // a returning user: the rarest thing in the whole game
  function keepUser() {
    const entry = S.userBack;
    entry.kept = true;
    S.userBack = null;
    S.userLit = false;
    S.stats.kept++;
    S.gags.cents++;
    syncLevel();
    const got = award(250000);
    const fresh = freshApps();
    say(`${entry.who} CAME BACK`, `RETURNING USER +${fmt(got)}  THE CHART HAS TWO DOTS NOW. REVENUE: ${S.revenue}${fresh}`, 3.2, 4, 'burst');
    hooks.sfx('user');
    voice('user_back', 4);
    hooks.show('jackpot');
    startRush();
  }
  // Somebody is actually using the thing, right now. With two users or more the app has never been this busy.
  // Everything scores triple while it lasts and the project manager counts the seconds.
  const rushName = () => (S.users >= 2 ? `${S.users} USERS AT ONCE` : 'ONE USER, ONLINE, RIGHT NOW');
  function startRush() {
    if (S.rush || S.phase !== 'play') return;
    S.rush = { left: RUSH + 3.2, time: RUSH, users: S.users, called: 99, from: S.apps };
    S.stats.rushes++;
    after(3.2, () => {
      if (S.phase !== 'play' || !S.rush) return;
      say(rushName(), `+2 ON THE SCORE MULTIPLIER FOR ${RUSH} SECONDS: X${lm()}${S.multMax ? ' (MAX)' : ''}. APPS PER USER: ${S.ratio.text}. IT HAS NEVER BEEN THIS LOW.`, 3, 3, 'alarm');
      voice('rush', 3);
      hooks.sfx('multiball');
      hooks.show('multiball');
    });
  }
  function rushTick(dt) {
    const r = S.rush;
    r.left -= dt;
    for (const [i, at] of [[0, 10], [1, 5]]) {
      if (r.left <= at && r.called > at) {
        r.called = at;
        const [main, sub] = SPEAKERS.pm_rush[i];
        say(main, sub, 2, 1, '', 'pm');
        // the report bot counts the last five out loud
        if (i === 1) voice('hurry', 2);
        else hooks.voice('pm_rush', 1, i);
      }
    }
    if (r.left > 0) return;
    S.rush = null;
    const [main, sub] = SPEAKERS.pm_rush[2];
    say(main, `${sub}  APPS PER USER: ${S.ratio.text} AGAIN.`, 2.6, 2, '', 'pm');
    hooks.voice('pm_rush', 2, 2);
  }
  function syncRatio() {
    const r = S.ratio;
    const v = S.users > 0 ? S.apps / S.users : null;
    r.value = v;
    r.balanced = S.balanced > 0;
    r.text = r.balanced ? '1 (BALANCED)' : v === null ? (S.apps > 0 ? 'INFINITE' : 'NOT A NUMBER') : v >= 10 ? fmt(Math.round(v)) : v.toFixed(1);
    r.rush = S.rush ? Math.max(0, Math.min(1, S.rush.left / S.rush.time)) : 0;
    r.paid = S.gags.paid;
  }
  // ... or they do not come back. Mum never leaves: she cannot find the way out.
  function loseUser(quiet = false, why = '') {
    const entry = S.userBack;
    S.userBack = null;
    S.userLit = false;
    if (!entry) return;
    let text;
    if (entry.who === 'YOUR MUM') {
      entry.kept = true;
      text = ['MUM IS STILL HERE', 'SHE CANNOT FIND THE LOG OUT BUTTON. SHE COUNTS.'];
    } else {
      S.userWho.splice(S.userWho.indexOf(entry), 1);
      S.users = S.userWho.length;
      S.stats.churned++;
      S.gags.cents--;
      text = why ? [`${entry.who} LEFT`, `${why} REVENUE: ${money(S.gags.cents)}`]
        : entry.me
          ? [`${entry.who} LEFT`, `YOU FOUND ANOTHER APP. IT WAS ALSO YOURS. REVENUE: ${money(S.gags.cents)}`]
          : [`${entry.who} LEFT`, `FOUND ANOTHER APP. ASKED FOR A REFUND. THE APP IS FREE. REVENUE: ${money(S.gags.cents)}`];
    }
    syncLevel();
    ballLeft.push(text);
    if (quiet) return;
    say(text[0], text[1], 2.8, 2);
    voice('user_gone', 2, 0.7);
  }

  // The credits meter. Everything the AI does costs credits; when they run out the plan upgrades itself.
  function nextPlan() {
    S.plan = Math.min(S.plan + 1, PLANS.length - 1);
    const [plan, price] = PLANS[S.plan];
    S.planName = plan;
    S.spent += price;
    S.credits = 100;
    S.stats.upgrades++;
    return [plan, price];
  }
  function spend(n) {
    if (S.mode?.id === 'credits' || S.phase !== 'play') return;
    if ((S.credits -= S.quirk.id === 'sale' ? n / 2 : n) > 0) return;
    const [plan, price] = nextPlan();
    S.ballSave = Math.max(S.ballSave, 5);
    say(`PLAN UPGRADED TO ${plan}`, `YOU WERE NOT ASKED. $${fmt(price)} A MONTH. ${PLAN_NOTE[plan] || 'A SHORT BALL SAVE IS INCLUDED.'}`, 2.6, 2, 'alarm');
    hooks.sfx('ballSave');
    voice('plan_upgraded', 2);
    watch('plan');
  }

  // the database goes again. Returns what there is to say about it the second and third time.
  function dbDeleted() {
    const n = ++S.stats.databases;
    S.gags.databasesDeleted = n;
    watch('db');
    if (n === 1) return '';
    if (n === 2) return 'AGAIN? THAT IS A RECORD.';
    if (n === 3) return '"I HAVE A SCREENSHOT. IS THAT A BACKUP?"';
    return `DATABASE NUMBER ${n}. YOU ARE GETTING FASTER AT THIS.`;
  }
  // a secret ends up on the website, where it is easier to find
  function leak(cost) {
    S.gags.apiKeyLeaks++;
    S.leak = 'SECRET KEY: pk_live_1234 (VISIBLE ON THE WEBSITE)';
    S.score = Math.max(0, S.score - cost);
    watch('leak');
  }

  // The safety net (the post between the flippers) is good for one save a ball: it rises, saves once, and is gone until the next ball.
  function raisePost(seconds) {
    if (S.friday) {
      after(2.9, () => S.phase === 'play' && say('NO SAFETY NET ON A FRIDAY', 'IT WENT HOME AT 4:59. SO DID EVERYBODY.', 2, 1));
      return false;
    }
    if (S.postUsed) {
      after(2.9, () => S.phase === 'play' && say('THE SAFETY NET IS OUT OF SAVES', 'ONE A BALL. IT STILL HAS NOT SAID WHAT IT SAVED.', 2, 1));
      return false;
    }
    S.post = Math.max(S.post, seconds);
    sim.setPost(true);
    hooks.sfx('post');
    return true;
  }
  function onPost() {
    if (S.post <= 0) return;
    S.post = 0;
    S.postUsed = true;
    S.stats.postSaves++;
    sim.setPost(false);
    add(2500);
    say('SAFETY NET USED', 'IT NEVER SAYS WHAT IT SAVED', 2, 2);
    hooks.sfx('post');
    voice('post_used', 2, 0.7);
  }

  // ---------- the shot chain: aimed play beats dribbling ----------
  // A different shot within the window raises the chain; the same shot again does nothing for it.
  // Returns the step this shot is (1 = no chain).
  function chainStep(key) {
    const ch = S.chain;
    // with several balls flying, shots happen by themselves: multiball has its jackpots, the chain is for one ball
    if (S.multiball) return 1;
    if (ch.left > 0 && ch.count > 0) {
      // a repeat neither extends the chain nor buys more time; going back and forth between two shots is a repeat too
      if (key === ch.last || key === ch.prev) return ch.count;
      ch.count = Math.min(CHAIN_MAX, ch.count + 1);
      ch.prev = ch.last;
      S.stats.chainSteps++;
    } else {
      ch.count = 1;
      ch.prev = '';
    }
    ch.last = key;
    ch.time = CHAIN_TIME + (S.quirk.id === 'chatty' ? 2 : 0);
    ch.left = ch.time;
    ch.name = ch.count > 1 ? `${CHAIN[ch.count]} X${ch.count}` : '';
    S.combo = ch.count;
    S.comboTimer = ch.left;
    S.stats.bestChain = Math.max(S.stats.bestChain, ch.count);
    if (ch.count >= 3) listDone('chain3', 2);
    // two different shots in a row and YESBOT ticks the next thing on the list for you. Nobody checks.
    else if (ch.count === 2) {
      const open = S.launchList.items.find((it) => !it.done && it.id !== 'chain3');
      if (open) listDone(open.id, 2, true);
    }
    return ch.count;
  }
  // five different shots in a row: the big one, and the chain starts over
  function chainTop() {
    const ch = S.chain;
    if (ch.count < CHAIN_MAX) return 0;
    S.stats.chains++;
    const got = award(150000);
    ch.count = 0;
    ch.left = 0;
    ch.last = ch.prev = '';
    S.combo = S.comboTimer = 0;
    ship(2);
    say(CHAIN[CHAIN_MAX], `FIVE DIFFERENT SHOTS IN A ROW +${fmt(got)}  NOBODY KNOWS WHY IT WORKS.`, 3, 3, 'burst');
    hooks.sfx('superJackpot');
    voice('chain_5', 3);
    hooks.show('jackpot');
    return got;
  }
  // shots that have their own award (Prompt Box, hammock, SHIP IT bank) still count for the chain and pay a little for it
  function chainSide(key, base = 8000) {
    const n = chainStep(key);
    if (n < 2) return;
    const got = award(base * n * againMult());
    if (n >= CHAIN_MAX) return chainTop();
    if (busy <= 0) say(S.chain.name, `CHAIN +${fmt(got)}  A DIFFERENT SHOT NEXT FOR X${n + 1}`, 1.6, 1);
    hooks.sfx('combo', n);
  }
  // DO IT AGAIN BUT GOOD: the next shots pay double
  function againMult() {
    if (S.again <= 0) return 1;
    S.again--;
    if (S.again === 0) after(1.9, () => S.phase === 'play' && say('IT IS GOOD NOW', 'BACK TO NORMAL PAY. IT LOOKS THE SAME.', 1.6, 1));
    return 2;
  }
  function doItAgain() {
    S.againLit = false;
    S.againUsed = true;
    S.againHold = 0;
    S.again = AGAIN_SHOTS;
    S.saveArmed = false; // the price: no ball save on this ball
    S.stats.agains++;
    spend(30);
    say('DO IT AGAIN BUT GOOD', `NEXT ${AGAIN_SHOTS} SHOTS PAY DOUBLE. THE BALL SAVE WAS SOLD TO PAY FOR IT.`, 3, 3, 'burst');
    hooks.sfx('accept');
    voice('again_good', 3);
    hooks.show('bank');
  }

  // ---------- TODAY'S LAUNCH: three small goals per ball ----------
  function newLaunchList() {
    const pool = LAUNCH_ITEMS.filter((it) => !(it.id === 'vague' && S.played.size >= wizardAt()) && !(it.id === 'agent' && S.multiball));
    const order = pool.map((_, i) => i).sort(() => Math.random() - 0.5);
    // the first ball always starts with the easy one, so the list explains itself
    const items = order.slice(0, 3).map((i) => pool[i]);
    if (S.ball === 1 && !items.some((it) => it.id === 'ship5')) items[0] = LAUNCH_ITEMS[0];
    S.launchList = { items: items.map((it) => ({ id: it.id, text: it.text, done: false })), done: 0, total: items.length };
    syncGuide();
  }
  // ONE headline: the single thing the next shot should be about. The most urgent thing wins and nothing else
  // is printed as a goal: undoing a takeover, a user who is online, a visitor or a click, broken shots, the mode,
  // multiball, the finale, then TODAY'S LAUNCH, bedtime and the Prompt Box.
  // S.guide = { kind, shot, text, hint }; S.headline is the same as one sentence.
  function syncGuide() {
    listGuide = launchGuide();
    let g = null;
    const mode = S.mode;
    if (S.phase !== 'play' || S.tilt) g = null;
    else if (S.takeover) g = { kind: 'takeover', shot: 'scoop', text: `${AI_NAME} HAS THE TABLE`, hint: 'PROMPT BOX SAYS "NO, UNDO THAT". OR LET IT FINISH AND SEE WHAT IT DELETES.' };
    else if (S.userLit && S.userBack) g = { kind: 'online', shot: 'user', text: `${S.userBack.who} IS ONLINE`, hint: `HIT THE REAL USER TARGET AGAIN TO KEEP THEM. ${Math.ceil(S.userLeft)}s` };
    else if (S.userLit) g = { kind: 'visitor', shot: 'user', text: 'SOMEBODY IS LOOKING AT YOUR APP', hint: `HIT THE REAL USER TARGET BEFORE THEY LEAVE. ${Math.ceil(S.userLeft)}s` };
    else if (S.signupLit && !mode && !S.multiball) g = { kind: 'signup', shot: 'orbitL', text: 'SOMEBODY CLICKED YOUR LINK', hint: 'EITHER ORBIT: SHOW THEM THE SIGN-UP PAGE' };
    else if (S.retry && !S.mode) g = { kind: 'retry', shot: 'scoop', text: 'TRY AGAIN, SAME PROMPT', hint: `PROMPT BOX: ${S.retry.name} AGAIN. ${Math.ceil(S.retry.left)}s` };
    else if (S.tag.lit) g = { kind: 'tag', shot: 'inlaneR', text: 'THE "MADE WITH AI" TAG', hint: `RIGHT INLANE HIDES IT: DOUBLE PAY, IF NOBODY ZOOMS IN. ${Math.ceil(S.tag.left)}s` };
    else if (S.broken.length) g = { kind: 'broken', shot: 'fix', text: `THE ${S.broken.map((k) => SHOT_NAME[k]).join(' AND THE ')} ${S.broken.length === 1 ? 'IS' : 'ARE'} BROKEN`, hint: 'ANY LETTER ON THE WALLS REPAIRS IT' };
    else if (mode) {
      const hint = mode.wizard ? 'EVERYTHING IS LIT. PROMPT BOX: SUPER JACKPOT.'
        : { better: 'ANY RAMP OR ORBIT SAYS IT AGAIN', fixit: `SHOOT THE ${SHOT_NAME[mode.lit] || 'LIT SHOT'}`, accept: 'SHIP IT TARGETS: TICK EVERY BOX. ONE BIG SHOT DELETES THE DATABASE.',
          jason: `SPIN THE SPINNERS: ${Math.max(0, JASON_SPINS - (mode.spun || 0))} MORE SPINS FOR THE NEXT WORD`,
          localhost: `KEEP THE BALL UP TOP: BUMPERS AND LANES KEEP THE LAPTOP AWAKE. ${mode.live ? 'IT IS AWAKE.' : 'IT IS DOZING OFF.'}`,
          credits: 'SLINGSHOTS AND BUMPERS FIND FREE CREDITS. PROMPT BOX: UPGRADE THE PLAN.' }[mode.id] || '';
      const shot = { fixit: mode.lit, jason: 'orbitL', localhost: 'bumper2', credits: 'scoop', better: 'ramp', accept: 'bank' }[mode.id] || 'scoop';
      g = { kind: 'mode', shot, text: mode.name, hint };
    } else if (S.multiball) g = { kind: 'multiball', shot: S.superLit ? 'scoop' : 'ramp', text: S.ultra ? `ULTRA MODE: TOKENS ${Math.ceil(S.tokens)}%` : 'ULTRA MODE',
      hint: S.superLit ? 'PROMPT BOX: SUPER JACKPOT' : S.ultra ? 'RAMPS: JACKPOT (COSTS TOKENS). PROMPT BOX: BUY TOKENS.' : 'RAMPS: JACKPOT' };
    else if (S.signupLit) g = { kind: 'signup', shot: 'orbitL', text: 'SOMEBODY CLICKED YOUR LINK', hint: 'EITHER ORBIT: SHOW THEM THE SIGN-UP PAGE' };
    else if (wizardReady()) g = { kind: 'finale', shot: 'scoop', text: `${AI_NAME} HAS DONE SOMETHING BIG`, hint: 'PROMPT BOX: GO AND LOOK' };
    else if (S.bedLit) g = { kind: 'bed', shot: 'hammock', text: 'BEDTIME', hint: 'SHOOT THE HAMMOCK AND LET THE AGENTS WORK' };
    // the modes are the game: a lit Prompt Box comes before the chores on the list
    else if (S.promptLit) g = { kind: 'prompt', shot: 'scoop', text: 'THE PROMPT BOX IS LIT', hint: `SHOOT IT AND TYPE SOMETHING. ANYTHING.${listGuide ? `  (LIST: ${listGuide.text})` : ''}` };
    else if (listGuide) g = { kind: 'list', ...listGuide };
    S.guide = g;
    S.headline = g ? `${g.text}: ${g.hint}` : '';
  }
  function launchGuide() {
    const open = S.launchList.items.find((it) => !it.done);
    if (!open || S.phase !== 'play') return null;
    const def = LAUNCH_ITEMS.find((it) => it.id === open.id);
    if (!def) return null;
    let shot = def.shot;
    let hint = def.hint;
    if (open.id === 'vague' && !S.promptLit) [shot, hint] = ['bank', 'SPELL SHIP IT, THEN THE PROMPT BOX'];
    if (open.id === 'bed' && !S.bedLit) [shot, hint] = ['', `SPIN THE SPINNERS: BEDTIME ${Math.round(S.sleepy)}%`];
    if (open.id === 'signup' && !S.signupLit) [shot, hint] = ['ramp', 'SHIP APPS UNTIL SOMEBODY CLICKS YOUR LINK'];
    if (open.id === 'signup' && S.signupLit) hint = 'EITHER ORBIT IS THE SIGN-UP PAGE';
    if (open.id === 'ship5') hint = `${Math.max(0, 5 - S.ballApps)} TO GO. ANY RAMP OR ORBIT SHIPS ONE.`;
    return { shot, text: open.text, hint };
  }
  // delay: seconds to wait so the punchline does not talk over the shot that earned it
  // auto: YESBOT ticked it (two different shots in a row), the player did not actually do it
  function listDone(id, delay = 1.9, auto = false) {
    const list = S.launchList;
    const item = list.items.find((it) => it.id === id && !it.done);
    if (!item || S.phase !== 'play') return;
    item.done = true;
    list.done++;
    S.stats.listItems++;
    const def = LAUNCH_ITEMS.find((it) => it.id === id);
    if (auto) S.stats.autoTicks++;
    const got = award(auto ? 10000 : 20000);
    const all = list.done === list.total;
    const punch = auto ? `TWO DIFFERENT SHOTS IN A ROW: ${AI_NAME} TICKED "${item.text}" FOR YOU. IT SAYS DONE. NOBODY CHECKED.` : def.punch;
    after(delay, () => {
      if (S.phase !== 'play') return;
      say(`LAUNCH LIST ${list.done}/${list.total}: DONE`, `${punch}  +${fmt(got)}  BONUS +${list.done * 25}%`, 2.6, 2, 'burst');
      hooks.sfx('bank');
      if (!all) return;
      S.stats.lists++;
      const all3 = award(75000);
      after(2.6, () => {
        if (S.phase !== 'play') return;
        say("TODAY'S LAUNCH IS COMPLETE", `+${fmt(all3)}  EVERYTHING ON THE LIST IS TICKED. USERS: ${S.users}.`, 3, 3, 'burst');
        hooks.sfx('extraBall');
        voice('list_done', 3);
        hooks.show('jackpot');
      });
    });
  }

  function sleepier(n) {
    if (S.bedLit || S.overnight > 0) return;
    if (S.quirk.id === 'tired') n *= 2;
    S.sleepy = Math.min(100, S.sleepy + n);
    if (S.sleepy >= 100) lightBed();
  }
  function lightBed(quiet = false) {
    if (S.bedLit || S.overnight > 0) return;
    S.bedLit = true;
    S.sleepy = 100;
    if (quiet) return;
    say('BEDTIME', 'THE HAMMOCK IS LIT. GO TO SLEEP AND LET THE AGENTS WORK.', 2.8, 3, 'alarm');
    hooks.sfx('mystery');
    voice('bed_lit', 3);
  }

  // ---------- running gags: remember what this player keeps doing ----------
  function callbackQuip(where) {
    const st = S.stats;
    const c = [];
    if (where !== 'over' && st.lastVia !== 'center' && st.sameVia >= 2) {
      c.push(['same', `${ORDINAL[Math.min(6, st.sameVia)]} BALL LOST TO THE SAME OUTLANE. HAVE YOU TOLD THE AI?`]);
    }
    if (where !== 'over' && st.lastVia === 'center' && st.via.center >= 2) {
      c.push(['middle', `STRAIGHT DOWN THE MIDDLE. ${st.via.center} TIMES. "FIX IT."`]);
    }
    if (where !== 'over' && S.ballTime < 9) c.push(['short', `THAT BALL LASTED ${Math.ceil(S.ballTime)} SECONDS. LONGER THAN MOST OF YOUR APPS.`]);
    if (S.apps >= 5 && S.users === 0) c.push(['zero', `${S.apps} APPS SHIPPED. 0 USERS. HAVE YOU TRIED A 4-SECOND VIDEO?`]);
    if (S.apps >= 5 && S.users > 0) c.push(['ratio', `${S.apps} APPS FOR ${S.users} ${S.users === 1 ? 'USER' : 'USERS'}. THAT IS ${Math.round(S.apps / S.users)} APPS EACH.`]);
    if (st.visitorsLost >= 2) c.push(['left', `${st.visitorsLost} VISITORS CAME, LOOKED AND LEFT. THEY WERE PROBABLY BOTS.`]);
    if (st.drains >= 2 && st.undoUsed === 0) c.push(['undo0', 'UNDO USED 0 TIMES. YOU DID NOT KNOW THERE WAS ONE.']);
    if (st.undoUsed >= 2) c.push(['undo', `UNDO USED ${st.undoUsed} TIMES. IT IS YOUR BEST FEATURE.`]);
    if (st.naps >= 4) c.push(['naps', `YOU POKED THE HAMMOCK ${st.naps} TIMES. LET THE FOUNDER SLEEP.`]);
    if (st.nights >= 1) c.push(['nights', `${st.nights} ${st.nights === 1 ? 'NIGHT' : 'NIGHTS'} OF UNATTENDED AGENTS. YOU SLEPT GREAT.`]);
    if (st.apologies >= 2) c.push(['sorry', `THE AI APOLOGISED ${st.apologies} TIMES. NOTHING ELSE CHANGED.`]);
    if (st.bumpers >= 25) c.push(['bump', `${st.bumpers} CONFIDENT ANSWERS SO FAR. SOME WERE EVEN TRUE.`]);
    if (st.saves >= 2) c.push(['saves', `${st.saves} BALLS UNDELETED. DO NOT ASK HOW.`]);
    if (st.better >= 3) c.push(['better', `"MAKE IT BETTER" SAID ${st.better} TIMES. IT IS THE SAME.`]);
    if (st.accepts >= 2) c.push(['accept', `YES TO ALL, ${st.accepts} TIMES. LINES READ: 0.`]);
    if (st.churned >= 1) c.push(['churn', `${st.churned} ${st.churned === 1 ? 'USER' : 'USERS'} LEFT. THEY SAID IT WAS NOT YOU. IT WAS THE APP.`]);
    if (st.kept >= 1) c.push(['kept', `${st.kept} RETURNING ${st.kept === 1 ? 'USER' : 'USERS'}. ON PURPOSE. FRAME IT.`]);
    if (st.upgrades >= 2) c.push(['plan', `PLAN UPGRADED ${st.upgrades} TIMES. $${fmt(S.spent)} A MONTH. REVENUE: ${S.revenue}.`]);
    if (st.asked >= 3) c.push(['asked', `YOU ASKED FOR ${st.asked} APOLOGIES. YOU GOT ALL OF THEM. THE BALL STAYED GONE.`]);
    if (st.unread >= 2) c.push(['unread', `${st.unread} PROMPTS SENT WITHOUT READING THEM. YOU WROTE THEM.`]);
    if (S.gags.apiKeyLeaks >= 1) c.push(['leak', 'YOUR SECRET KEY IS STILL ON THE WEBSITE. IT HAS MORE VISITORS THAN THE APP.']);
    if (S.gags.mumVisits >= 2) c.push(['mum', `MUM PHONED ${S.gags.mumVisits} TIMES. SHE IS YOUR MOST ACTIVE USER.`]);
    if (st.databases >= 1) c.push(['db', `DATABASES DELETED: ${st.databases}. USERS AFFECTED: ${S.users}.`]);
    if (st.modesFailed >= 2) c.push(['backlog', `${st.modesFailed} THINGS LEFT HALF DONE. THEY ALL SAY "DONE".`]);
    if (st.ignored >= 3) c.push(['ignored', `${st.ignored} PROMPTS IGNORED. TRY SAYING PLEASE.`]);
    if (st.tilts >= 1) c.push(['tilt', 'THE AI FORGOT EVERYTHING ONCE ALREADY. WHO ARE YOU AGAIN?']);
    if (S.saturation.value <= 0.6 && S.users === 0) c.push(['value', `AN APP OF YOURS IS WORTH ${S.saturation.text} OF AN APP NOW. THERE ARE JUST SO MANY.`]);
    if (st.fridays >= 1) c.push(['friday', `SHIPPED ON A FRIDAY ${st.fridays === 1 ? 'ONCE' : `${st.fridays} TIMES`}. THE WEEKEND WAS LOVELY. YOU DID NOT LOOK.`]);
    if (st.helpIgnored >= 2) c.push(['help', `THE LAST REAL DEVELOPER OFFERED TO HELP ${st.helpOffers} TIMES. HE IS STILL STANDING THERE.`]);
    if (st.tokensOut >= 1) c.push(['tokens', `OUT OF TOKENS ${st.tokensOut === 1 ? 'ONCE' : `${st.tokensOut} TIMES`}. EVERY TIME IT WAS PROMPT TWO.`]);
    if (st.boycotts >= 1) c.push(['boycott', `${st.boycotts} ${st.boycotts === 1 ? 'BOYCOTT' : 'BOYCOTTS'}. ${fmt(S.reviews)} REVIEWS. YOU HAVE NEVER BEEN SO WELL KNOWN.`]);
    if (st.modelsCheap >= 2) c.push(['cheap', `THE CHEAP MODELS SAVED YOU ${money(S.gags.saved)}. THEY COST YOU ${st.modelsCheap} APPS.`]);
    if (st.crawlers >= 1) c.push(['crawl', `${S.downloads} DOWNLOADS. ${st.crawlers} OPENED THE APP. ${st.crawlers === 1 ? 'IT WAS A CRAWLER' : 'THEY WERE CRAWLERS'}. STILL COUNTS.`]);
    if (st.autoModes >= 2) c.push(['auto', `${AI_NAME} STARTED ${st.autoModes} THINGS WITHOUT BEING ASKED. YOU SAID "NICE".`]);
    if (st.jackpots >= 3) c.push(['jack', `${st.jackpots} JACKPOTS. THE AGENTS WANT A RAISE.`]);
    if (where === 'over' && S.level === 0) c.push(['idea', 'STILL AN IDEA GUY. IT IS A GREAT IDEA THOUGH.']);
    const fresh = c.filter(([id]) => id !== lastCallback);
    if (!fresh.length) return '';
    const [id, text] = fresh[draw(`cb:${where}`, 97) % fresh.length];
    lastCallback = id;
    return text;
  }

  // ---------- game and ball flow ----------
  // opts.quirk: the id of the quirk this game should have ('none' for a plain game; used by the checks)
  function startGame(opts = {}) {
    const quirk = opts.quirk === 'none' ? { id: 'none', text: '', sub: '' } : QUIRKS.find((q) => q.id === opts.quirk) || pick(QUIRKS);
    Object.assign(S, {
      quirk, again: 0, againLit: false, againHold: 0, againUsed: false, postUsed: false, guide: null,
      chain: { count: 0, left: 0, time: CHAIN_TIME, last: '', prev: '', name: '' },
      phase: 'play', score: 0, ball: 1, bonusX: 1, extraBall: false, promptLit: false, mysteryLit: false, undo: true,
      mode: null, completed: 0, choosing: null, locks: 0, ramps: 0, launches: 0, extraIn: 6, multiball: false, multiballs: 0,
      jackpot: 0, jackpots: 0, superLit: false, addBallLit: false, orbits: 0, orbitsToLock: 3, bumperTally: 0,
      combo: 0, tilt: false, pendingBalls: 0, sleepy: 0, bedLit: false, overnight: 0, clock: '', morning: '', post: 0,
      apps: 0, users: 0, userWho: [], lastApp: '', userLit: false, userLeft: 0, userIn: 8, level: 0, stats: newStats(),
      signupLit: false, userBack: null, userSeq: 0, ballApps: 0, wizards: 0, credits: 100, plan: 0, planName: PLANS[0][0], spent: 0, leak: '',
      gags: newGags(), apology: { n: 0, left: 0 },
      rules: { ...RULES }, rewrites: [], broken: [], takeover: null, rush: null, balanced: 0,
      saturation: { value: 1, idle: 0, low: false, text: '100%' }, friday: false, fridayLit: false, fridayHold: 0, fridayUsed: false,
      help: { lit: false, left: 0, time: HELP_TIME, used: false }, headline: '',
      tokens: 100, ultra: null, news: { main: '', sub: '', left: 0 }, retry: null, downloads: 0, bumperValue: 8000,
      reviews: 0, reviewsLabel: 'NO REVIEWS YET', tag: { lit: false, left: 0, time: TAG_TIME, hidden: 0, hideTime: TAG_HIDE, shots: 0 },
      upperWindow: 0, lastPlungePower: 0, magnet: { armed: opts.quirk !== 'none', cooldown: 0, grabs: 0 },
    });
    fridayOpen = false;
    watchWait = 0;
    // the paying stranger is user number 4 or 5 of a game (opts.payAt: the checks ask for an earlier one)
    S.gags.payAt = opts.payAt ?? 4 + Math.floor(Math.random() * 2);
    syncRatio();
    S.played.clear();
    S.seen.clear();
    bits.length = 0;
    ballLeft = [];
    busy = 0;
    syncLevel();
    S.lanes.fill(false);
    S.standups.fill(false);
    timers.length = 0;
    scoopT = 0;
    hammockT = 0;
    zeroUsers = 0;
    lastCallback = '';
    if (quirk.id === 'mum') S.userIn = 4;
    if (quirk.id === 'early') S.locks = 1;
    while (sim.balls.length) sim.removeBall(sim.balls[0]);
    sim.resetDrops();
    sim.setPost(false);
    hooks.sfx('start');
    hooks.sfx('music', 'main');
    voice('start', 3);
    hooks.show('mode');
    startBall();
  }

  function startBall() {
    S.phase = 'play';
    S.tilt = false;
    S.tiltWarn = 0;
    sim.state.flippersEnabled = true;
    S.bumperHits = S.shots = S.spins = 0;
    S.combo = 0;
    S.ballSave = 0;
    S.ballTime = 0;
    S.saveArmed = true;
    S.skillLane = Math.floor(Math.random() * 4);
    S.ballApps = 0;
    ballUsers = 0;
    S.apology.left = 0;
    ballLeft = [];
    bits.length = 0;
    S.chain.count = S.chain.left = 0;
    S.chain.last = S.chain.prev = S.chain.name = '';
    S.again = 0;
    S.againUsed = false;
    S.againHold = 0;
    S.againLit = true;
    S.postUsed = false;
    S.post = 0;
    // whatever YESBOT rewrote or broke is as new again on the next ball
    S.rules = { ...RULES };
    S.rewrites = [];
    S.broken = [];
    S.takeover = null;
    S.rush = null;
    S.friday = S.fridayLit = S.fridayUsed = false;
    S.fridayHold = 0;
    fridayOpen = false;
    fridayExtra = 0;
    S.help = { lit: false, left: 0, time: HELP_TIME, used: false };
    S.tag = { lit: false, left: 0, time: TAG_TIME, hidden: 0, hideTime: TAG_HIDE, shots: 0 };
    S.ultra = null;
    S.bumperValue = 8000;
    S.upperWindow = 0;
    S.lastPlungePower = 0;
    S.magnet = { armed: S.quirk.id !== 'none', cooldown: 0, grabs: S.magnet.grabs };
    // a mode that failed with the last ball is still on offer for a moment: same prompt, new ball
    if (S.retry) S.retry.left = S.retry.time;
    sim.spawnBall();
    say(`BALL ${S.ball}`, `SKILL SHOT: LANE ${'VIBE'[S.skillLane]}   APPS ${S.apps}   USERS ${S.users}`, 3, 2);
    if (S.ball === 2) exactLine('ball_start', 0, 2);
    else if (S.ball === 3 && !S.extraBall) exactLine('ball_start', Math.random() < 0.5 ? 1 : 2, 2);
    // every ball starts with the Prompt Box open: a mode a ball is there for the taking
    if (promptWanted() && !S.mode) S.promptLit = true;
    newLaunchList();
    const list = S.launchList.items.map((it, i) => `${i + 1}. ${it.text}`).join('   ');
    if (S.ball === 1 && S.quirk.text && !S.extraBall) {
      after(3, () => S.phase === 'play' && say(S.quirk.text, S.quirk.sub, 3, 2, 'roll'));
      after(6, () => S.phase === 'play' && say("TODAY'S LAUNCH", list, 3.4, 1));
    } else after(3, () => S.phase === 'play' && say("TODAY'S LAUNCH", list, 3.4, 1));
    // mum is a user now, so mum phones
    if (S.gags.mum && S.gags.mumCallDue) {
      S.gags.mumCallDue = false;
      after(3.4, () => {
        if (S.phase !== 'play' || S.tilt) return;
        const i = Math.min(S.gags.mumVisits++, SPEAKERS.mum_call.length - 1);
        const got = add(10000);
        say(SPEAKERS.mum_call[i][0], `${SPEAKERS.mum_call[i][1]}  +${fmt(got)} FOR PICKING UP`, 3.2, 2, '', 'mum');
        hooks.voice('mum_call', 2, i);
      });
    }
  }

  function musicFor() {
    if (S.mode?.wizard) return 'friday';
    if (S.multiball) return 'multiball';
    return S.mode ? 'mode' : 'main';
  }

  // share: how much of the mode's pay was earned (1 = all of it)
  function endMode(done, share = 1, why = '') {
    const mode = S.mode;
    if (!mode) return;
    S.mode = null;
    if (done) {
      S.completed++;
      S.stats.modesWon++;
      const got = award(mode.pay * share);
      ship(3);
      if (mode.wizard) say('EVERYTHING IS BACK', `+${fmt(got)}  NOBODY KNOWS HOW. DO NOT TOUCH IT.`, 3.4, 3, 'burst');
      else say(`${mode.name} COMPLETE`, `+${fmt(got)}  ${why || line('mode_done', 3)}`, 3.2, 3, 'burst');
      hooks.sfx('modeDone');
      hooks.show('jackpot');
      if (mode.retried) S.stats.retryWins++;
    } else {
      S.stats.modesFailed++;
      // one more go: the Prompt Box takes the same prompt again for a few seconds (once per mode start)
      const again = !mode.wizard && !mode.retried && !S.tilt && S.played.size < wizardAt();
      if (again) S.retry = { id: mode.id, name: mode.name, left: RETRY_TIME, time: RETRY_TIME };
      say(`${mode.name} ENDED`, `${why || (Math.random() < 0.6 ? mode.fail : line('mode_fail', 2))}${again ? `  PROMPT BOX: TRY AGAIN, SAME PROMPT. ${RETRY_TIME} SECONDS.` : ''}`, 2.8, 2);
      hooks.sfx('modeFail');
    }
    // the Prompt Box is ready for the next vague idea as soon as this one is over
    if (!mode.wizard && !S.retry && S.phase === 'play' && promptWanted()) S.promptLit = true;
    if (mode.wizard) {
      S.played.clear();
      S.wizards++;
      S.stats.wizards++;
    }
    syncLevel();
    hooks.sfx('music', musicFor());
  }

  function startMode(mode, retried = false) {
    S.mode = { ...mode, left: mode.time, hits: 0, retried };
    S.retry = null;
    if (mode.wizard) S.ultra = null;
    if (!mode.wizard) {
      S.played.add(mode.id);
      S.seen.add(mode.id);
    }
    syncLevel();
    S.promptLit = false;
    S.bumperTally = 0;
    say(mode.name, mode.intro, 3.4, 4, 'alarm');
    hooks.sfx('modeStart', mode.id);
    voice(`mode_${mode.id}`, 4);
    hooks.show('mode');
    const m = S.mode;
    if (mode.id === 'better') {
      // no shot is "the" shot: any ramp or orbit is the same prompt again. Two of them pay double; which two keeps changing.
      m.double = twoOf(BETTER_SHOTS);
      m.value = 25000;
      S.magnet.armed = true;
    }
    if (mode.id === 'fixit') {
      const whole = BETTER_SHOTS.filter((k) => !S.broken.includes(k));
      m.lit = whole[Math.floor(Math.random() * whole.length)];
    }
    if (mode.id === 'accept') {
      m.trap = BIG_SHOTS[Math.floor(Math.random() * BIG_SHOTS.length)];
      m.banked = 0;
      S.magnet.armed = true;
    }
    if (mode.id === 'jason') {
      m.words = [...MISREAD].sort(() => Math.random() - 0.5).slice(0, mode.goal);
      m.spun = 0;
    }
    if (mode.id === 'localhost') {
      m.up = 0;
      m.live = false;
      m.upPaid = 0;
    }
    if (mode.id === 'credits') {
      S.hurry = 200000 * baseX();
      S.hurryCalled = false;
      S.quota = 1;
    }
    if (mode.wizard) {
      S.pendingBalls += Math.max(0, 3 - sim.balls.length);
      armMultiball();
      S.ballSave = Math.max(S.ballSave, 10);
      const again = dbDeleted();
      if (again) after(3.4, () => S.mode?.wizard && say(`${AI_NAME} DELETED EVERYTHING`, again, 2.4, 3));
    } else if (S.wizardLeft > 0) {
      const left = S.wizardLeft;
      after(3.5, () => S.phase === 'play' && say(`${left} MORE ${left === 1 ? 'MODE' : 'MODES'}`, `THEN ${AI_NAME} DOES SOMETHING BIG AT THE PROMPT BOX`, 2, 1));
    } else after(3.5, () => S.phase === 'play' && say(`${AI_NAME} HAS AN IDEA`, 'FINISH THIS, THEN GO TO THE PROMPT BOX. IT IS A BIG IDEA.', 2.2, 1));
    hooks.sfx('music', musicFor());
  }

  const twoOf = (list) => [...list].sort(() => Math.random() - 0.5).slice(0, 2);

  // A ramp, an orbit or the Prompt Box was shot while a mode runs. Returns true when the mode
  // took the shot and the usual award for it should be skipped.
  function modeShot(key) {
    const mode = S.mode;
    if (!mode) return false;
    switch (mode.id) {
      case 'better': {
        if (!BETTER_SHOTS.includes(key)) return false;
        mode.hits++;
        S.stats.better++;
        const twice = mode.double.includes(key);
        const got = award(mode.value * (twice ? 2 : 1));
        mode.value += 25000;
        // the AI "improves" the table: one rule is rewritten and stays rewritten until the ball is lost.
        // It does not say which. The switch that gives it away pays for noticing.
        const change = rewriteRule();
        if (mode.hits >= mode.goal) {
          const secret = S.rewrites.filter((x) => !x.found).length;
          return endMode(true, 1, secret ? `IT LOOKS THE SAME BUT BETTER. ${secret} ${secret === 1 ? 'RULE IS' : 'RULES ARE'} STILL DIFFERENT. FIND ${secret === 1 ? 'IT' : 'THEM'}.` : 'IT LOOKS THE SAME BUT BETTER'), true;
        }
        mode.double = twoOf(BETTER_SHOTS);
        say(BETTER[Math.min(mode.hits, BETTER.length - 1)], `+${fmt(got)}${twice ? ' (DOUBLE)' : ''}  ${change ? 'I DO NOT KNOW WHAT IT CHANGED BUT IT WORKS. SOMETHING PAYS DIFFERENTLY NOW.' : pick(QUIPS.better_done)}`, 2.6, 2);
        hooks.sfx('target');
        voice('make_better', 2, 0.6);
        return false;
      }
      case 'fixit': {
        if (mode.lit !== key) return false;
        mode.hits++;
        const got = award(30000 * mode.hits);
        if (mode.hits >= mode.goal) {
          // the choice: finish with everything repaired for double pay, or just finish and live with what is broken
          const names = S.broken.map((k) => SHOT_NAME[k]).join(' AND THE ');
          return endMode(true, S.broken.length ? 1 : 2, S.broken.length ? `IT SAYS FIXED. THE ${names} ${S.broken.length === 1 ? 'IS' : 'ARE'} STILL BROKEN. A WALL TARGET REPAIRS.` : 'FIXED PROPERLY: DOUBLE PAY. NOTHING ELSE IS BROKEN. NOBODY CAN EXPLAIN IT.'), true;
        }
        // every fix breaks something else: that shot goes dark and pays nothing until a wall target repairs it
        const breakable = BETTER_SHOTS.filter((k) => k !== key && !S.broken.includes(k));
        let victim = '';
        if (S.broken.length < 2 && breakable.length > 1) {
          victim = breakable[Math.floor(Math.random() * breakable.length)];
          S.broken.push(victim);
          S.stats.broke++;
        }
        const whole = BETTER_SHOTS.filter((k) => k !== key && !S.broken.includes(k));
        mode.lit = whole[Math.floor(Math.random() * whole.length)] || key;
        say('YOU ARE ABSOLUTELY RIGHT!', `+${fmt(got)}  FIXED. ${victim ? `NOW THE ${SHOT_NAME[victim]} IS BROKEN. A LETTER ON THE WALLS REPAIRS IT. ` : ''}${mode.goal - mode.hits} MORE.`, 2.8, 2);
        hooks.sfx('target');
        voice('fix_it', 2, 0.7);
        return false;
      }
      case 'accept': {
        // a SHIP IT target is a box to tick: it counts, and it is never the trap
        if (key === 'drop') {
          mode.hits++;
          S.stats.accepts++;
          const got = award(15000);
          say('TICKED A BOX', `+${fmt(got)}  "I AGREE". TO WHAT? ${Math.max(0, mode.goal - mode.hits)} MORE FOR FULL PAY.`, 1.6, 2);
          hooks.sfx('accept');
          return false;
        }
        if (key === mode.trap) {
          const again = dbDeleted();
          endMode(false, 0, `YOU ACCEPTED "DELETE THE DATABASE". ${again || 'YOU DID NOT READ IT.'}`);
          hooks.show('drain');
          return true;
        }
        mode.hits++;
        S.stats.accepts++;
        const got = award(25000);
        say('ACCEPTED', `+${fmt(got)}  YOU DID NOT READ IT. ${Math.max(0, mode.goal - mode.hits)} MORE FOR FULL PAY.`, 1.8, 2);
        hooks.sfx('accept');
        return false;
      }
      case 'jason':
        // the spinners read the error; a full orbit is worth half a word on top of what its spinner gave
        if ((key === 'orbitL' || key === 'orbitR') && (mode.spun += JASON_SPINS / 2) >= JASON_SPINS) jasonWord();
        return false;
      case 'localhost': {
        if (key === 'orbitL' || key === 'orbitR') {
          mode.left = Math.min(mode.time, mode.left + 5);
          say('PLUGGED IN THE CHARGER', '+5 SECONDS OF BEING LIVE', 1.6, 2);
          hooks.sfx('target');
          return false;
        }
        if (key !== 'ramp' && key !== 'center') return false;
        return laptopStep(), !S.mode;
      }
      case 'credits': {
        if (key !== 'scoop') return false;
        const [plan, price] = nextPlan();
        mode.hits++;
        const got = add(S.hurry);
        mode.left = mode.time;
        mode.free = 0;
        S.hurryCalled = false;
        S.ballSave = Math.max(S.ballSave, 8);
        if (mode.hits >= mode.goal) return endMode(true, 1, `YOU ARE ON ${plan} NOW. $${fmt(price)} A MONTH. REVENUE: ${S.revenue}.`), true;
        say(`UPGRADED TO ${plan}`, `+${fmt(got)}  $${fmt(price)} A MONTH. BALL SAVE INCLUDED. CREDITS REFILLED.`, 2.6, 3, 'burst');
        hooks.sfx('ballSave');
        return true;
      }
    }
    return false;
  }

  // IT IS LIVE (ON MY LAPTOP): one more person got the link. A ramp does it, and so do four seconds of the ball
  // staying on the upper table (the laptop stays awake while something is moving up there).
  function laptopStep(awake = false) {
    const mode = S.mode;
    const [main, sub] = QUIPS.laptop[Math.min(mode.hits, QUIPS.laptop.length - 1)];
    mode.hits++;
    const got = award(30000 * mode.hits);
    if (mode.hits >= mode.goal) return endMode(true, 1, 'MOVED IT TO THE CLOUD. THE CLOUD IS ALSO YOUR LAPTOP.');
    say(awake ? 'THE LAPTOP STAYED AWAKE' : main, `+${fmt(got)}  ${awake ? `${main}. ` : ''}${sub}`, 2.6, 2);
    hooks.sfx('target');
  }

  // OUT OF CREDITS: slingshots and bumpers shake a little more out of the meter. There are only so many free trials:
  // 15 seconds' worth between two plan upgrades.
  function freeCredits(seconds) {
    const mode = S.mode;
    const give = Math.min(seconds, 15 - (mode.free || 0), mode.time - mode.left);
    if (give <= 0) return;
    mode.free = (mode.free || 0) + give;
    mode.left += give;
  }

  // WHO IS THIS JASON? the next word of the error message, and how it is read
  function jasonWord() {
    const mode = S.mode;
    const w = mode.words[mode.hits];
    mode.hits++;
    mode.spun = 0;
    const got = award(w.pay);
    if (mode.hits >= mode.goal) return endMode(true, 1, `"${w.says}"`);
    say(`ERROR: ${w.word}`, `"${w.says}"  +${fmt(got)}`, 2.6, 2, 'roll');
    hooks.sfx('target');
    voice('jason_word', 2, 0.5);
  }

  function armMultiball() {
    S.multiball = true;
    S.multiballs++;
    S.jackpot = Math.round(60000 * baseX());
    S.jackpots = 0;
    S.superLit = false;
    S.addBallLit = true;
  }
  function endMultiball() {
    S.multiball = false;
    S.superLit = false;
    S.addBallLit = false;
  }

  function endBall(x = 0) {
    const asleep = S.overnight > 0;
    const friday = S.friday;
    S.friday = S.fridayLit = false;
    S.help.lit = false;
    S.tag.lit = false;
    S.tag.hidden = 0;
    // a mode that got somewhere before the ball went is not a failure: it pays for what was done. It says done.
    const mo = S.mode;
    let modeLine = null; // for the receipt: the drain line talks over the mode's own goodbye
    if (mo && !mo.wizard && mo.hits > 0) {
      S.stats.lostBallWins++;
      const was = S.score;
      endMode(true, Math.min(1, mo.hits / mo.goal) * 0.5, 'THE BALL IS GONE. BUT IT SAYS DONE.'); // half pay for the part that got done
      modeLine = [`${mo.name}: IT SAYS DONE`, `THE BALL WENT FIRST. +${fmt(S.score - was)} FOR THE ${Math.min(mo.hits, mo.goal)} OF ${mo.goal} THAT GOT DONE.`];
    } else endMode(false);
    S.ultra = null;
    endMultiball();
    S.overnight = 0;
    S.clock = '';
    // a new user who was still making up their mind does not wait for the next ball
    if (S.userBack) loseUser(true);
    S.userLit = false;
    S.rush = null;
    endTakeover('lost');
    S.gags.takeoverDue = false;
    S.broken = [];
    S.post = 0;
    sim.setPost(false);
    S.choosing = null;
    S.phase = 'bonus';
    S.guide = null;
    S.headline = '';
    S.againLit = false;
    S.again = 0;
    S.chain.count = S.chain.left = 0;
    S.combo = S.comboTimer = 0;
    S.apology = { n: 0, left: S.tilt ? 0 : APOLOGIES };
    bits.length = 0;
    if (S.gags.mum) S.gags.mumCallDue = true;
    hooks.sfx('music', 'main');
    const st = S.stats;
    const via = x < -1.5 ? 'left' : x > 1.5 ? 'right' : 'center';
    st.drains++;
    st.via[via]++;
    st.sameVia = via === st.lastVia ? st.sameVia + 1 : 1;
    st.lastVia = via;
    hooks.show('drain');
    let t = 3.2;
    if (S.tilt) {
      S.bonusShown = 0;
      say('NO BONUS', 'THE AI IS REFRESHING. IT FORGOT WHAT WE WERE DOING.', 2.8, 4);
    } else {
      // an itemised receipt: apps times users, more or less
      // this ball's own work: the pile of older apps is not paid for again on every ball
      const base = S.ballApps * 5000 + S.shots * 2000 + S.bumperHits * 250 + S.spins * 100;
      const list = S.launchList;
      // like the score multiplier, the parts of the bonus multiplier add up (and stop at MAX_X): they do not multiply each other
      const bonusMult = Math.min(MAX_X, S.bonusX + S.users + 0.25 * list.done);
      const bonus = Math.round(base * bonusMult);
      const items = [
        [`LINES OF CODE WRITTEN: ${fmt(S.bumperHits * 1000 + S.spins * 40 + S.shots * 500)}`, 'LINES OF CODE READ: 0'],
        [`APPS SHIPPED: ${S.apps}`, `${S.ballApps} THIS BALL X 5,000 + ${S.shots} SHOTS X 2,000`],
        [usersLabel(), S.users ? `+${S.users} ON THE BONUS MULTIPLIER FOR HAVING ${S.users === 1 ? 'A USER' : 'USERS'}` : 'NO USER BONUS. TRY HAVING A USER.'],
      ];
      if (list.total) {
        items.push([`TODAY'S LAUNCH: ${list.done} OF ${list.total} DONE`, list.done ? `BONUS +${list.done * 25}%${list.done === list.total ? '. A WHOLE LIST. THAT IS A FIRST.' : ''}`
          : 'THE LIST IS STILL THERE TOMORROW. IT ALWAYS IS.']);
      }
      // one line about this ball's own work
      if (S.ballApps > 0) {
        items.push([`NEWEST APP: ${S.lastApp}`, ballUsers ? `${ballUsers} ${ballUsers === 1 ? 'PERSON' : 'PEOPLE'} SIGNED UP THIS BALL. NOT FOR THIS APP. BUT STILL.` : `${S.ballApps} ${S.ballApps === 1 ? 'APP' : 'APPS'} THIS BALL. PEOPLE WHO OPENED ONE: YOU, TO CHECK.`]);
      }
      if (st.bestChain >= 3 && S.ball === 3 && !S.extraBall) items.push([`BEST CHAIN: ${st.bestChain} DIFFERENT SHOTS IN A ROW`, 'YOU CALLED IT "A SYSTEM". IT WAS NOT A SYSTEM.']);
      if (modeLine) items.push(modeLine);
      // who walked away during this ball
      if (ballLeft.length) items.push(ballLeft.at(-1));
      // the last real developer saw how many apps went out in one ball
      if (S.ballApps > 10 && st.drains !== 3) {
        const pool = SPEAKERS.reviewer_ball;
        let i = draw('reviewer_ball', pool.length);
        if (i === 1 && !S.gags.apiKeyLeaks) i = 0;
        items.push([i === 2 ? `${S.ballApps} APPS IN ONE BALL` : pool[i][0], pool[i][1], 'reviewer', i]);
      }
      // the third lost ball: the last real developer cannot hold it in any longer
      if (friday) {
        // the gamble is over. Total calm.
        say('THE DATABASE IS FINE. PROBABLY.', `SHIPPING ON FRIDAY EARNED +${fmt(fridayExtra)}. NOBODY IS IN UNTIL MONDAY TO CHECK.`, 2.2, 4, '', 'ai');
        voice('ship_friday_over', 3);
      } else if (st.drains === 3) {
        say('DID YOU READ ANY OF IT?', '"NO. BUT IT SAYS DONE."', 2.2, 4);
        voice('reviewer_read', 3);
      } else if (asleep) say('YOU SLEPT THROUGH IT', 'THE AGENTS DID NOT NOTICE EITHER', 1.9, 4);
      else say(line('drain', 3), callbackQuip('drain'), 1.9, 4);
      t = friday || st.drains === 3 ? 2.2 : 1.9;
      for (const [main, sub, who, index] of items) {
        after(t, () => {
          say(main, sub, who ? 2.25 : 1.45, 4, '', who || '');
          if (who) hooks.voice('reviewer_ball', 3, index);
          hooks.sfx('target');
        });
        t += who ? 2.2 : 1.4;
      }
      after(t, () => {
        S.score += bonus;
        S.bonusShown = bonus;
        say(`BONUS ${fmt(bonus)}`, `${bonusMult >= MAX_X ? `MAX X${MAX_X}` : `X${bonusMult}`}   REVENUE: ${S.revenue}`, 2.4, 4, 'roll');
        hooks.sfx('bonus');
        voice('bonus', 1, 0.5);
      });
      t += 2.5;
      // WHAT SHIPPED THIS WEEK: one line of model news while the next ball is on its way (not after the last one)
      if (S.ball < 3 || S.extraBall) {
        after(t, () => {
          say('WHAT SHIPPED THIS WEEK', news(2.6), 2.6, 4, 'roll');
          hooks.sfx('lane');
          const own = NEWS_VOICE[S.news.index];
          if (!(own !== undefined && exactLine('news', own, 2)) && Math.random() < 0.5) exactLine('news', 0, 2);
        });
        t += 2.6;
      }
    }
    after(t, () => {
      if (S.extraBall) {
        S.extraBall = false;
        say('SHOOT AGAIN', 'SAME PROMPT, DIFFERENT RESULT', 2, 4);
        voice('shoot_again', 3);
      } else {
        S.ball++;
        S.bonusX = 1;
        S.lanes.fill(false);
      }
      if (S.ball > 3) return gameOver();
      startBall();
    });
  }

  // A press during the recap: once the result has been on for 3 seconds, go straight back to attract.
  function skipRecap() {
    if (S.phase !== 'over' || S.time - overAt < 3) return false;
    timers.length = 0;
    S.phase = 'attract';
    attractTimer = 0;
    return true;
  }

  function gameOver() {
    S.phase = 'over';
    overAt = S.time;
    const record = hooks.gameOver(S.score);
    if (record) say(`NEW HIGH SCORE ${fmt(S.score)}`, line('high_score', 5), 3.6, 5, 'burst');
    else say('GAME OVER', line('game_over', 5), 3.6, 5);
    hooks.sfx(record ? 'highScore' : 'gameOver');
    hooks.sfx('music', 'attract');
    if (record) hooks.show('jackpot');
    // the launch recap: what the game remembers about this session
    const leaks = S.gags.apiKeyLeaks;
    const g = S.gags;
    const db = S.stats.databases;
    const mum = S.userWho.some((u) => u.who.startsWith('YOUR MUM'));
    const popular = g.usedApp
      ? [`MOST POPULAR APP: ${g.usedApp}`, `1 USER: ${g.usedBy}. THE OTHER ${fmt(Math.max(0, S.apps - 1))} APPS SHARE THE REST: 0.`]
      : [`MOST POPULAR APP: ${g.firstApp || 'NONE YET'}`, S.apps ? 'OPENED 1 TIME. BY YOU. TO CHECK THAT IT WAS LIVE.' : 'YOU SHIPPED NOTHING. HONESTLY? THE SAFEST LAUNCH SO FAR.'];
    const recap = [
      [`${S.apps} APPS SHIPPED`, `${usersLabel()}   REVENUE: ${S.revenue}   RANK: ${S.levelName}`],
      popular,
      [`PLAN: ${S.planName}. SPENT ON PLANS: $${fmt(S.spent)} A MONTH`, `REVENUE: ${S.revenue}   SECRETS LEAKED: ${leaks}${leaks ? ' (ALL)' : ''}   DATABASES DELETED: ${db}${db ? `. USERS AFFECTED: ${S.users ? 'ZERO REAL USERS' : 'ZERO'}` : ''}`],
      ...(S.stats.helpOffers ? [[`THE LAST REAL DEVELOPER OFFERED TO HELP ${S.stats.helpOffers} ${S.stats.helpOffers === 1 ? 'TIME' : 'TIMES'}`,
        `${S.stats.helped ? `YOU LET HIM LOOK ${S.stats.helped === 1 ? 'ONCE' : `${S.stats.helped} TIMES`}. YOU NODDED.` : 'YOU SAID "IT SAYS DONE".'} HE WAS RIGHT ABOUT ${Math.max(1, S.stats.helpIgnored + db + leaks + S.stats.fridays + S.stats.takeoverRides)} ${Math.max(1, S.stats.helpIgnored + db + leaks + S.stats.fridays + S.stats.takeoverRides) === 1 ? 'THING' : 'THINGS'}.`]] : []),
      ...(S.reviews ? [[`REVIEWS: ${fmt(S.reviews)}. USERS: ${S.users}.`, `${S.reviewsLabel}${S.stats.boycotts ? `   BOYCOTTS: ${S.stats.boycotts}. YOUR BEST MARKETING SO FAR.` : ''}${S.stats.tagFound ? '   THE HANDS HAD SEVEN FINGERS.' : ''}`]] : []),
      ...(S.stats.ultras ? [[`ULTRA MODE X${S.stats.ultras}`, `TOKENS USED: ${S.stats.tokensOut ? 'ALL OF THEM' : 'MOST OF THEM'}   PROMPTS: 2   RESULT: ${g.ultraResult || 'THE BUTTON IS NOW BLUE'}.`]] : []),
      ...(S.stats.boycotts ? [[SPEAKERS.handmade[4][0], SPEAKERS.handmade[4][1], 'handmade']] : []),
      ['LAUNCH THREAD 1/47', `"I BUILT ${S.apps} APPS IN ONE SITTING WITH ZERO EXPERIENCE."  LIKES: ${mum ? '1 (YOU, FROM YOUR PHONE)' : '0. SHOULD HAVE POSTED A 4-SECOND CLIP.'}`],
      ['WHAT WE LEARNED', callbackQuip('over') || 'NOTHING. BUT IT SAYS DONE.'],
    ];
    let t = 3.6;
    for (const [main, sub, who] of recap) {
      after(t, () => {
        say(main, sub, 3, 5, '', who || '');
        if (who === 'handmade') hooks.voice('handmade', 4, 4);
      });
      t += 3;
    }
    // the AI's closing question, answered by the numbers
    after(t, () => {
      say('"THAT WAS GREAT! WHAT DID WE MAKE?"', `${fmt(S.apps)} APPS. ${S.users} ${S.users === 1 ? 'USER' : 'USERS'}. ${S.revenue}. IT SAYS DONE.`, 3.4, 5, '', 'ai');
      hooks.voice('game_over', 5, 9);
    });
    after(t + 3.4, () => {
      S.phase = 'attract';
      attractTimer = 0;
    });
  }

  function onDrain(x) {
    if (S.phase !== 'play') return;
    hooks.sfx('drain');
    const left = sim.balls.length + S.pendingBalls;
    if (S.ballSave > 0 && !S.tilt && !S.friday) {
      S.pendingBalls++;
      S.stats.saves++;
      say('BALL SAVED', line('ball_saved', 3), 2, 2);
      hooks.sfx('ballSave');
      scare();
      return;
    }
    if (left >= 1) {
      if (left === 1 && S.multiball) {
        const receipt = ultraReceipt(false);
        S.ultra = null;
        endMultiball();
        if (S.mode?.wizard) endMode(true);
        else {
          say('ULTRA MODE OVER', `${receipt || 'BACK TO ONE AGENT.'} IT IS ASKING WHERE EVERYONE WENT.`, 3, 2);
          exactLine('ultra_over', 0, 2);
        }
        hooks.sfx('music', musicFor());
      } else if (S.ultra && S.multiball) {
        // one agent fewer: the meter slows down
        S.stats.laidOff++;
        say('LAYING OFF AN AGENT', `${left} LEFT. THE TOKENS BURN SLOWER NOW. TOKENS ${Math.max(0, Math.round(S.tokens))}%`, 1.8, 2);
        voice('laid_off', 2, 0.5);
      }
      return;
    }
    endBall(x);
  }

  // ---------- shots ----------
  // Every real shot ships an app. The display says which one, and how many users it has.
  // key: which shot it was, for the chain (ramp, center, orbitL, orbitR)
  function shot(base, kind, key = kind) {
    const mult = chainStep(key);
    S.shots++;
    // what an app is worth before this one joins the pile
    const worth = S.saturation.value;
    ship(1);
    spend(2);
    // doubles do not stack: DO IT AGAIN BUT GOOD and a Friday are both "double"
    const butGood = againMult();
    const hid = S.tag.hidden > 0;
    const again = S.friday || hid ? 2 : butGood;
    const got = award(base * mult * again * worth);
    if (hid) tagRisk();
    if (S.friday) {
      fridayExtra += got / 2;
      S.stats.fridayExtra += got / 2;
    }
    const tag = `${S.friday ? '  (FRIDAY: DOUBLE)' : hid ? '  (TAG HIDDEN: DOUBLE)' : again > 1 ? '  (DOUBLE: BUT GOOD)' : ''}${worth < 1 ? `  APP VALUE ${Math.round(worth * 100)}%` : ''}${watched()}`;
    if (mult >= CHAIN_MAX) return chainTop();
    if (mult > 1) {
      say(S.chain.name, `CHAIN +${fmt(got)}${tag}  APP ${S.apps}: ${S.lastApp}`, 1.8, 1);
      hooks.sfx('combo', mult);
      voice('combo', 1, 0.5);
    } else if ((!tag || (worth < 1 && !S.friday && again === 1 && !(S.userBack && S.userLit))) && quipCooldown <= 0 && Math.random() < 0.35) spokenQuip(kind, 1, 0.5);
    else say(`APP ${S.apps} IS LIVE`, `${S.lastApp}. USERS: ${S.users}${tag}`, 1.8, 0);
  }

  function lock(sub) {
    if (S.multiball) return;
    // out of tokens with agents still wandering about the table: nobody new is hired until they have gone
    if (sim.balls.length + S.pendingBalls > 1) return;
    S.locks++;
    if (S.locks >= 3) {
      S.locks = 0;
      armMultiball();
      S.pendingBalls += 2;
      S.ballSave = Math.max(S.ballSave, 10);
      S.tokens = 100;
      S.ultra = { agents: 3, peak: 3, burn: ULTRA_BURN * 3, used: 0, jackpots: 0, bought: 0, warned: false };
      S.stats.ultras++;
      say('GOING ULTRA', `ULTRA MODE. 40 AGENTS. WHAT COULD IT COST?  RAMP JACKPOT ${fmt(S.jackpot)}. EVERY AGENT BURNS TOKENS.`, 3.4, 4, 'alarm');
      hooks.sfx('multiball');
      hooks.sfx('music', musicFor());
      voice('multiball', 4);
      hooks.show('multiball');
    } else {
      listDone('agent', 2.3);
      say(pick(QUIPS.lock[S.locks - 1]), sub || `${3 - S.locks} MORE AND YOU GO ULTRA. SAY YES TO WHATEVER THEY ASK.`, 2.2, 2);
      voice(`lock_${S.locks}`, 3);
    }
  }

  function jackpot() {
    const got = award(S.jackpot / baseX());
    S.jackpots++;
    S.stats.jackpots++;
    S.jackpot += 20000;
    ship(1);
    // in ULTRA MODE a jackpot is the agents agreeing on something, and that costs a slice of the meter
    if (S.ultra) {
      S.tokens -= ULTRA_JACKPOT;
      S.ultra.used += ULTRA_JACKPOT;
      S.ultra.jackpots++;
    }
    say('JACKPOT', S.mode?.wizard ? `+${fmt(got)}   ${pick(QUIPS.calm)}` : `+${fmt(got)}   NEXT ${fmt(S.jackpot)}${S.ultra ? `   TOKENS ${Math.max(0, Math.round(S.tokens))}%` : ''}`, 2.2, 3, 'burst');
    hooks.sfx('jackpot');
    voice('jackpot', 3);
    hooks.show('jackpot');
    if (S.jackpots % 3 === 0 && !S.superLit) {
      S.superLit = true;
      after(1.4, () => {
        if (!S.superLit) return;
        say('SUPER JACKPOT IS LIT', 'SHOOT THE PROMPT BOX. THE AGENTS ALL SAID YES.', 2.6, 3, 'alarm');
        voice('super_lit', 3);
      });
    }
  }

  function checkCrossShip(eligible) {
    if (!eligible || S.upperWindow <= 0 || S.phase !== 'play' || S.tilt) return;
    S.upperWindow = 0;
    S.stats.crossShips++;
    const got = award(35000);
    ship(1);
    say('CROSS-SHIPPED!', `UPPER FLIPPER COMBO +${fmt(got)}  SHIPPED ACROSS THE WHOLE STACK.`, 2.4, 2, 'burst');
    hooks.sfx('combo', 3);
    voice('cross_ship', 3);
    hooks.show('bank');
  }

  // key: 'ramp' = the PUBLISH ramp on the right, 'center' = the LAUNCH ramp up the middle
  function onRamp(key) {
    hooks.sfx('ramp');
    if (brokenShot(key)) return;
    S.ramps++;
    shot((key === 'center' ? (S.quirk.id === 'viral' ? 40000 : 20000) : 15000) * S.rules[key], 'ramp', key);
    checkCrossShip(key === 'center');
    if (modeShot(key)) return;
    if (--S.extraIn === 0) {
      S.extraBall = true;
      say('EXTRA BALL', 'ONE MORE RETRY', 2.5, 3, 'burst');
      hooks.sfx('extraBall');
      voice('extra_ball', 4);
    }
    if (S.multiball) return jackpot();
    if (key === 'center') {
      // a launch post: hype brings the next visitor closer
      S.launches++;
      S.userIn -= 2;
      listDone('launch', 2.3);
      if (quipCooldown <= 0) {
        quipCooldown = 2.5;
        say(`LAUNCH POST ${S.launches}`, pick(QUIPS.launch), 2.2, 1);
        voice('launch', 1, 0.4);
      }
      return;
    }
    if (!S.mode?.wizard) lock();
  }

  function onOrbit(side) {
    // either orbit leads to the sign-up page (it used to be the left one only: too many clicks went unanswered)
    const signup = S.signupLit;
    orbitAward(side);
    // an orbit is also the sign-up page, whatever else is going on
    if (signup && S.phase === 'play') openSignup();
  }
  function orbitAward(side) {
    hooks.sfx('orbit');
    if (brokenShot(side === 'left' ? 'orbitL' : 'orbitR')) return;
    S.orbits++;
    shot(10000, 'orbit', side === 'left' ? 'orbitL' : 'orbitR');
    checkCrossShip(side === 'left');
    if (modeShot(side === 'left' ? 'orbitL' : 'orbitR')) return;
    if (S.multiball) {
      if (!S.addBallLit) return;
      S.addBallLit = false;
      S.pendingBalls++;
      S.ballSave = Math.max(S.ballSave, 8);
      say('ONE MORE AGENT', S.ultra ? 'NOBODY ASKED FOR THIS ONE. THE METER DID NOTICE.' : 'NOBODY ASKED FOR THIS ONE', 2.4, 3, 'burst');
      hooks.sfx('multiball');
      voice('add_a_ball', 3);
      hooks.show('multiball');
      return;
    }
    // enough apps in a row and another agent turns up to help
    if (!S.mode?.wizard && --S.orbitsToLock <= 0) {
      S.orbitsToLock = Math.min(6, 3 + S.multiballs);
      lock('THAT MANY APPS NEEDS MORE HANDS. NONE OF THEM YOURS.');
    }
  }

  function mystery() {
    S.mysteryLit = false;
    const award = pick(MYSTERY);
    say(`ASK ${AI_NAME}`, 'THINKING...', 1.7, 4, 'roll');
    hooks.sfx('mystery');
    voice('mystery', 3);
    after(1.7, () => {
      if (S.phase !== 'play') return;
      const sub = award.run(S, api);
      say(award.text, typeof sub === 'string' ? sub : award.sub, 2.8, 4, 'burst');
      hooks.sfx('bank');
      hooks.show('bank');
    });
    return 3.6;
  }

  function lightPrompt(main, sub) {
    S.promptLit = true;
    S.bumperTally = 0;
    say(main, sub, 2.6, 3, 'burst');
    voice('prompt_lit', 3);
  }
  const promptWanted = () => !S.promptLit && !S.choosing && S.played.size < wizardAt();

  // modes this game has not seen yet come first, so the finale keeps getting closer and nothing is farmed
  // the two modes that bend the table itself (rules rewritten, shots broken) are not anybody's first mode
  function modesOnOffer(shuffle = (list) => list.sort(() => Math.random() - 0.5)) {
    const open = MODES.filter((mo) => !S.played.has(mo.id));
    const gentle = open.filter((mo) => seasoned() || !['better', 'fixit'].includes(mo.id));
    const fresh = shuffle(gentle.length ? gentle : open).sort((x, y) => S.seen.has(x.id) - S.seen.has(y.id));
    return fresh.slice(0, 3).map((mo) => mo.id);
  }
  // The Prompt Box was lit and nobody typed anything. YESBOT does not wait for instructions.
  function autoPrompt() {
    const id = modesOnOffer()[0];
    const mode = MODES.find((mo) => mo.id === id);
    if (!mode) return;
    S.promptLit = false;
    S.stats.autoModes++;
    say('YOU TYPED NOTHING', `${AI_NAME} STARTED ANYWAY. IT ASSUMED YOU MEANT: "${mode.name}".`, 1.8, 3, 'roll');
    hooks.sfx('mystery');
    voice('prompt_idle', 3);
    after(1.8, () => {
      if (S.phase !== 'play' || S.mode || S.tilt || S.choosing || S.multiball) return void (S.promptLit = promptWanted() || S.promptLit);
      startMode(mode);
    });
  }

  // ---------- the Prompt Box: a blind typing gamble ----------
  // Three vague prompts. Behind each is a mode the player cannot see until it is sent.
  // Not touching the flippers sends the first one unread: ACCEPT ALL.
  function openPrompt() {
    const shuffle = (list) => {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    };
    const options = shuffle(modesOnOffer(shuffle));
    const prompts = options.map(() => pick(PROMPTS));
    S.choosing = { kind: 'prompt', options, prompts, index: 0, before: 0, sinceStep: 9, left: 5, time: 5, touched: false };
    showChoice();
  }
  function showChoice() {
    const ch = S.choosing;
    if (ch.kind === 'model') say(`> ${ch.prompts[ch.index]}_`, `WHICH MODEL? ${ch.index + 1} OF ${ch.prompts.length}   FLIPPERS: CHANGE   BOTH: PICK   DO NOTHING: THE CHEAPEST`, ch.left + 0.3, 4);
    else say(`> ${ch.prompts[ch.index]}_`, `PROMPT ${ch.index + 1} OF ${ch.prompts.length}   FLIPPERS: CHANGE   BOTH: SEND   DO NOTHING: ACCEPT ALL`, ch.left + 0.3, 4);
  }
  function chooseStep(side) {
    const ch = S.choosing;
    const other = sim.flippers[side === 'left' ? 'right' : 'left'];
    if (other.pressed) {
      // both flippers: send it. If the first of the two presses just moved the menu, put it back.
      if (ch.sinceStep < 0.25) ch.index = ch.before;
      ch.touched = true;
      return confirmChoice();
    }
    ch.before = ch.index;
    ch.sinceStep = 0;
    ch.touched = true;
    ch.left = Math.max(ch.left, 2.5);
    ch.index = (ch.index + (side === 'left' ? -1 : 1) + ch.options.length) % ch.options.length;
    hooks.sfx('lane');
    showChoice();
  }
  function confirmChoice() {
    const ch = S.choosing;
    S.choosing = null;
    if (ch.kind === 'model') return pickModel(ch);
    S.promptLit = false;
    const unread = !ch.touched;
    const i = unread ? 0 : ch.index;
    const mode = MODES.find((mo) => mo.id === ch.options[i]);
    if (unread) {
      S.stats.accepts++;
      S.stats.unread++;
      const got = award(25000 * (S.quirk.id === 'todo' ? 2 : 1));
      say('ACCEPT ALL', `YOU DID NOT READ IT. ACCEPTED. +${fmt(got)}`, 1.6, 4, 'burst');
      hooks.sfx('accept');
      voice('yes_all', 3);
    } else {
      say(`SENT: ${ch.prompts[i]}`, `${AI_NAME} HEARD: "${mode.name}". CLOSE ENOUGH.`, 1.6, 4, 'roll');
      hooks.sfx('mystery');
      if (/GTA|OPEN WORLD/.test(ch.prompts[i])) exactLine('gta', Math.min(S.gags.gta++, 3)) || voice('prompt_typed', 3);
      else voice('prompt_typed', 3);
    }
    // the reveal: only now does anybody learn what was asked for
    after(1.6, () => {
      if (S.phase !== 'play' || S.mode || S.tilt) return;
      startMode(mode);
      listDone('vague', 3.5);
    });
    scoopT = 1.6 + 3.2;
  }

  function onScoop() {
    hooks.sfx('scoop');
    ship(1);
    spend(6); // every prompt costs credits
    chainSide('scoop');
    let hold = 1.15;
    if (S.takeover) {
      hold = undoTakeover();
    } else if (wizardReady()) {
      startMode(WIZARD);
      hold = 3.2;
    } else if (S.mode?.wizard || (S.multiball && S.superLit)) {
      const got = award(S.mode?.wizard ? 120000 : (S.jackpot * 3) / baseX());
      S.superLit = false;
      S.stats.jackpots++;
      ship(5);
      say('IT ACTUALLY WORKS', `SUPER JACKPOT +${fmt(got)}`, 2.8, 4, 'burst');
      hooks.sfx('superJackpot');
      voice('super_jackpot', 4);
      hooks.show('jackpot');
      hold = 1.6;
    } else if (S.mode && modeShot('scoop')) {
      hold = 1.6;
    } else if (S.mode && !S.mode.wizard && S.mode.id !== 'accept' && !S.mode.asked && !S.multiball && !S.choosing) {
      // once per mode the Prompt Box asks which model should help with it
      S.mode.asked = true;
      openModels();
      hold = 0;
    } else if (S.retry && !S.mode && !S.choosing) {
      // TRY AGAIN, SAME PROMPT: the mode that just failed starts over, no menu
      const mode = MODES.find((mo) => mo.id === S.retry.id);
      S.stats.retries++;
      startMode(mode, true);
      after(3.5, () => S.mode?.retried && S.phase === 'play' && say('SAME PROMPT. NEW RESULT. PROBABLY.', `${mode.name}: ONE MORE GO.`, 1.8, 1));
      hold = 3.2;
    } else if (S.ultra && S.multiball && !S.mode) {
      buyTokens();
      hold = 1.2;
    } else if (S.promptLit && !S.mode && !S.choosing) {
      openPrompt();
      voice('prompt_open', 3);
      hooks.sfx('mystery');
      hold = 0;
    } else if (S.mysteryLit) {
      hold = mystery();
    } else if (!S.mode && !S.multiball && !S.choosing && --S.gags.pickIn <= 0) {
      // every third idle prompt the box asks which model should answer
      S.gags.pickIn = 3;
      openModels();
      hold = 0;
    } else if (!S.mode && Math.random() < 0.5) {
      // the only prompt this player knows, typed again; the answer pays based on nothing
      const n = ++S.stats.better;
      const got = add(pick([1, 404, 5000, 12345, 40000, 0, 25000]));
      say(n <= BETTER.length ? BETTER[n - 1] : `MAKE IT BETTER X${n}`, `"DONE!"  +${fmt(got)}  (BASED ON NOTHING)`, 2.2, 1);
      voice('make_better', 1, 0.5);
      hold = 1.3;
    } else {
      add(5000);
      S.stats.ignored++;
      spokenQuip('scoop_ignored', 1, 0.6);
    }
    // SHIP ON FRIDAY is on offer whenever the box is not busy with a menu or an undo
    fridayOpen = hold > 0 && !S.choosing && fridayOffered();
    if (fridayOpen) {
      hold = Math.max(hold, 1.8);
      fridayArmed = !(sim.flippers.left.pressed && sim.flippers.right.pressed);
    }
    scoopT = Math.max(scoopT, hold);
  }

  function onDrop(id) {
    add(2500);
    switchHit();
    hooks.sfx('drop', id);
    if (S.mode?.id === 'accept') modeShot('drop');
    if (!sim.drops.every((d) => d.down)) return;
    const shipPay = award(25000);
    ship(2);
    chainSide('bank');
    checkCrossShip(true);
    listDone('ship', 2.7);
    if (promptWanted()) lightPrompt('SHIP IT!', S.mode ? 'THE PROMPT BOX IS LIT FOR LATER' : 'THE PROMPT BOX IS LIT. TYPE SOMETHING. ANYTHING.');
    else if (S.mode && !S.mode.wizard && S.promptLit) {
      // the Prompt Box is lit already: shipping it anyway buys the running mode more time
      S.mode.left = Math.min(S.mode.time, S.mode.left + 8);
      say('SHIP IT!', `+${fmt(shipPay)}  SHIPPED IT ANYWAY: +8 SECONDS ON ${S.mode.name}`, 1.8, 2);
      voice('ship_it', 2, 0.7);
    } else if (!S.mysteryLit && !S.mode) {
      S.mysteryLit = true;
      say('SHIP IT!', `+${fmt(shipPay)}  ASK ${AI_NAME} IS LIT AT THE PROMPT BOX`, 1.8, 2);
      voice('ship_it', 2, 0.7);
    } else {
      say('SHIP IT!', `+${fmt(shipPay)}   APPS ${S.apps}   USERS ${S.users}`, 1.8, 1);
      voice('ship_it', 2, 0.7);
    }
    hooks.sfx('bank');
    hooks.show('bank');
    after(1.2, () => sim.resetDrops());
  }

  function onLane(id) {
    hooks.sfx('lane');
    switchHit();
    if (S.skillLane >= 0) {
      if (id === S.skillLane) {
        const got = award(50000);
        ship(1);
        say('IT SAYS DONE!', `SKILL SHOT +${fmt(got)}`, 2.6, 3, 'burst');
        hooks.sfx('jackpot');
        voice('skill_shot', 3);
        hooks.show('bank');
      }
      S.skillLane = -1;
    }
    add(S.rules.lane);
    found('lane');
    S.lanes[id] = true;
    if (S.lanes.every(Boolean)) {
      S.lanes.fill(false);
      S.bonusX = Math.min(6, S.bonusX + 1);
      add(20000);
      say('VIBE CHECK PASSED', `BONUS X${S.bonusX}`, 2.2, 2);
      hooks.sfx('bank');
      voice('vibe_check', 2);
      hooks.show('bank');
    }
  }

  function onBumper(id) {
    S.bumperHits++;
    S.stats.bumpers++;
    // every bumper hit is a download. A download is not a user, but it is something: it pays more with every hit of
    // this ball, and while the apps are worth little (APP VALUE under 75%) each one buys a point of it back.
    const n = ++S.downloads;
    const got = award(S.bumperValue * S.rules.bumper);
    S.bumperValue = Math.min(20000, S.bumperValue + 1000);
    found('bumper');
    switchHit();
    hooks.sfx('bumper', id);
    const mode = S.mode;
    if (mode?.id === 'credits') freeCredits(1.5); // a free trial of some other AI: the meter gets a little back
    if (mode?.id === 'localhost') mode.up += 1; // jiggling the mouse keeps the laptop awake
    spend(3);
    if (S.saturation.value < 0.75) {
      S.saturation.idle = Math.max(0, S.saturation.idle - 0.5);
      S.stats.valueFromDownloads++;
      syncSaturation();
    }
    if (n % DOWNLOADS_EACH === 0) {
      // one of the downloads opened the app!
      S.stats.crawlers++;
      const big = award(50000);
      quipCooldown = 4;
      say('A USER?', `DOWNLOAD ${n} OPENED THE APP. +${fmt(big)}`, 1.7, 2, 'burst');
      hooks.sfx('user');
      hooks.show('bank');
      after(1.7, () => {
        if (S.phase !== 'play') return;
        say('IT WAS A CRAWLER', `STILL COUNTS. DOWNLOADS: ${n}. USERS: ${S.users}.${S.saturation.value < 1 ? ` APP VALUE ${S.saturation.text}.` : ''}`, 2, 2);
        voice('crawler', 2, 0.6);
      });
      return;
    }
    // enough confident answers and the Prompt Box opens on its own
    if (++S.bumperTally >= 20 && promptWanted() && !S.mode) {
      return lightPrompt('ENOUGH GUESSING', 'THE PROMPT BOX IS LIT. ASK NICELY THIS TIME.');
    }
    if (quipCooldown <= 0 && Math.random() < 0.3) {
      quipCooldown = 2.5;
      return say(`DOWNLOADS: ${n}`, `+${fmt(got)}  ${S.saturation.value < 0.75 ? `APP VALUE CLIMBING: ${S.saturation.text}. ` : ''}${pick(QUIPS.downloads)}`, 1.8, 0);
    }
    spokenQuip('bumper', 0.25, 0.5);
  }

  // The hammock: a bouncy toy most of the time; at bedtime it takes the ball and the night begins.
  function onHammock(ev) {
    add(7500);
    switchHit();
    checkCrossShip(true);
    if (S.bedLit && ev.ball && !ev.ball.held && S.overnight <= 0) {
      S.bedLit = false;
      S.sleepy = 0;
      S.overnight = NIGHT;
      S.stats.nights++;
      chainSide('hammock', 15000);
      listDone('bed', 3.3);
      nightTick = 2.2;
      sim.catchInHammock(ev.ball);
      hammockT = 2.2;
      say('GOOD NIGHT', `AGENTS RUNNING UNATTENDED FOR ${NIGHT} SECONDS. EVERY SWITCH +5,000.`, 3.2, 3, 'alarm');
      hooks.sfx('night');
      if (musicFor() === 'main') hooks.sfx('music', 'mode');
      voice('night', 3);
      hooks.show('multiball');
      return;
    }
    S.stats.naps++;
    hooks.sfx('hammock');
    if (S.overnight <= 0 && !S.bedLit) sleepier(10);
    if (quipCooldown <= 0) voice('hammock', 0, 0.3);
    quip('hammock', 0.8);
  }

  // the bedside clock runs from 23:00 to 07:00 over the length of the night
  function nightClock() {
    const minutes = Math.round(((NIGHT - S.overnight) / NIGHT) * 480 / 10) * 10 + 23 * 60;
    return `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }
  function morning() {
    S.overnight = 0;
    S.clock = '';
    const result = pick(MORNING);
    S.morning = result.text;
    say('THE MORNING AFTER', `OVERNIGHT THE AGENTS... ${result.text}`, 2.4, 3, 'roll');
    hooks.sfx('morning');
    if (!(result.text === 'RAN A LOOP OF JUDGES ALL NIGHT' && exactLine('morning', Math.random() < 0.5 ? 2 : 3))) voice('morning', 3);
    after(2.4, () => {
      if (S.phase !== 'play') return;
      const sub = result.run(S, api);
      say(result.text, typeof sub === 'string' ? sub : result.sub, 3, 3, 'burst');
      hooks.sfx('bank');
      hooks.show('bank');
    });
    hooks.sfx('music', musicFor());
  }

  // F-I-X on the left wall and Y-E-S on the right wall: the two things a vibe coder types
  function onStandup(ev) {
    add(S.rules.standup);
    found('standup');
    switchHit();
    hooks.sfx('target');
    // a letter on the walls also turns one broken shot off and on again
    repairShot();
    S.standups[ev.id] = true;
    const ids = ev.bank === 'fix' ? [0, 1, 2] : [3, 4, 5];
    if (!ids.every((i) => S.standups[i])) return;
    ids.forEach((i) => (S.standups[i] = false));
    const got = award(15000);
    hooks.show('bank');
    listDone(ev.bank, 2.7);
    if (ev.bank === 'fix') {
      const n = ++S.stats.fixes;
      const title = n <= FIXES.length ? FIXES[n - 1] : `FIX IT X${n}`;
      if (!S.mysteryLit) {
        S.mysteryLit = true;
        say(title, `"YOU ARE ABSOLUTELY RIGHT!"  ASK ${AI_NAME} IS LIT AT THE PROMPT BOX`, 2.6, 2);
      } else {
        const up = raisePost(15);
        say(title, up ? '"YOU ARE ABSOLUTELY RIGHT!"  THE SAFETY NET IS UP BETWEEN THE FLIPPERS. IT SAVES ONCE.' : '"YOU ARE ABSOLUTELY RIGHT!"  IT FIXED SOMETHING. IT WILL NOT SAY WHAT.', 2.6, 2);
      }
      hooks.sfx('bank');
      voice('fix_it', 2, 0.7);
      return;
    }
    S.stats.accepts++;
    const result = pick(ACCEPTED);
    // every other YES TO ALL (the first, the third...) is the big one: you said yes to everything, so it takes over
    // (not on the very first ball of a player who has not won a mode yet: one new thing at a time)
    const everything = seasoned() && S.gags.yes++ % 2 === 0;
    say('YES TO ALL', `+${fmt(got)}  (YOU DID NOT READ IT)`, 1.4, 2);
    hooks.sfx('accept');
    voice('yes_all', 2, 0.6);
    after(1.4, () => {
      if (S.phase !== 'play') return;
      if (everything && startTakeover()) return;
      // the table is busy (a mode, multiball, the night): it takes over as soon as there is room
      if (everything) S.gags.takeoverDue = true;
      result.run(S, api);
      say('YOU ACCEPTED:', result.text, 2.4, 2);
      hooks.sfx('bank');
    });
  }

  // The REAL USER target. Nearly always there is nobody.
  function onUser() {
    switchHit();
    checkCrossShip(true);
    if (S.userLit && S.userBack) return keepUser();
    if (S.userLit) return addUser();
    add(1500);
    hooks.sfx('target');
    quip('nouser', 0.6);
  }

  function onSpin(count) {
    const prev = S.spins;
    S.spins += count;
    if (Math.floor(S.spins / 15) > Math.floor(prev / 15)) S.magnet.armed = true;
    add(250 * count * S.rules.spin);
    found('spin');
    hooks.sfx('spin', count);
    if (S.mode?.id === 'jason' && (S.mode.spun += count) >= JASON_SPINS) jasonWord();
    sleepier(count * 2.5);
  }

  function onMagnet(ev) {
    if (S.phase !== 'play' || S.tilt) return;
    if (!S.magnet.armed || S.magnet.cooldown > 0 || !ev.ball || ev.ball.held || (ev.speed ?? 0) <= 2.5) return;
    S.magnet.armed = false;
    S.magnet.cooldown = 14;
    S.magnet.grabs++;
    S.stats.hallucinations++;
    sim.catchInMagnet(ev.ball);
    const got = award(25000);
    ship(1);
    spend(4);
    say('HALLUCINATION!', `${line('hallucination', 3)}  +${fmt(got)}`, 2.8, 3, 'roll', 'ai');
    hooks.sfx('mystery');
    hooks.show('bank');
  }

  function onOutlane(ev) {
    add(5000);
    if (S.undo && !S.tilt && ev.ball && !ev.ball.held) {
      S.undo = false;
      S.stats.undoUsed++;
      sim.undo(ev.ball, ev.side);
      // the undo that cannot undo: it fails out loud, and the ball comes back anyway
      S.stats.undoFails++;
      say('UNDOING...', '"CAN YOU UNDO THAT?"  "SURE!"', 1, 3, 'roll');
      hooks.sfx('kickback');
      voice('kickback', 3);
      after(1, () => S.phase === 'play' && say('UNDO FAILED', 'IT DID NOT KNOW HOW TO UNDO. IT PUT THE BALL BACK BY HAND.', 1.5, 3, 'alarm'));
      after(2.5, () => {
        if (S.phase !== 'play') return;
        say('THE BALL IS BACK', '"IT SAID SORRY, SO WE ARE GOOD."', 1.8, 3, 'burst');
        voice('undo_failed', 2);
      });
      hooks.show('bank');
      return;
    }
    hooks.sfx('outlane');
    spokenQuip('outlane', 1, 0.6);
    if (S.ballSave <= 0) scare(); // with a ball save running, the drain that follows does the scaring
  }

  // "Ask it to apologise." A flipper press in the first seconds after a lost ball. It always does.
  function apologise() {
    const ap = S.apology;
    if (ap.n >= SPEAKERS.apology.length) return;
    const i = ap.n++;
    S.stats.asked++;
    ap.left = Math.max(ap.left, 1.5);
    const got = add(ap.n * 1000);
    for (const timer of timers) timer.t += 0.9; // the receipt waits while it is busy being sorry
    const last = ap.n === SPEAKERS.apology.length;
    say(`${i === 4 ? TAG.pm : ''}${SPEAKERS.apology[i][0]}`, last ? `+${fmt(got)}  THE BALL IS STILL GONE.` : `APOLOGY ${ap.n}  +${fmt(got)}  ASK AGAIN. IT DOES NOT MIND.`, 1.1, 4, '', i === 4 ? 'pm' : 'ai');
    hooks.voice('apology', 3, i);
    hooks.sfx('accept');
    if (last) ap.left = 0;
  }

  // Returns the points this event was worth, for score pop-ups.
  function handle(ev) {
    if (ev.type === 'flipUp') {
      if (S.choosing) chooseStep(ev.side);
      else if (S.phase === 'bonus' && S.apology.left > 0) apologise();
      else if (S.phase === 'play' && !S.tilt) {
        // classic lane change: the flippers rotate the lit top lanes
        if (ev.side === 'left') S.lanes.push(S.lanes.shift());
        else S.lanes.unshift(S.lanes.pop());
        if (S.skillLane >= 0 && sim.balls.some((b) => b.inLane)) {
          S.skillLane = (S.skillLane + (ev.side === 'left' ? 3 : 1)) % 4;
        }
      }
      hooks.sfx('flip');
      return 0;
    }
    if (ev.type === 'hit') return hooks.sfx('hit', ev.strength), 0;
    if (ev.type === 'plunge') {
      if (S.phase === 'play' && !S.tilt) S.lastPlungePower = ev.power ?? 0;
      return hooks.sfx('plunge', ev.power), 0;
    }
    if (ev.type === 'hammockOut' || ev.type === 'magnetDone') return hooks.sfx('eject'), 0;
    if (ev.type === 'scoop' && (S.phase !== 'play' || S.tilt)) {
      // no award, but the ball must always come back out
      hooks.sfx('scoop');
      scoopT = Math.max(scoopT, 0.9);
      return 0;
    }
    if (S.phase !== 'play' && ev.type !== 'drain') return 0;
    if (S.tilt && ev.type !== 'drain') return 0;
    if (ev.type === 'upperFlip') {
      S.upperWindow = 2.2;
      hooks.sfx('target');
      return 0;
    }
    const before = S.score;
    switch (ev.type) {
      case 'laneExit':
        S.againLit = false;
        if (S.saveArmed) {
          S.saveArmed = false;
          S.ballSave = 12;
        }
        if (S.skillLane >= 0 && S.lastPlungePower > 0 && S.lastPlungePower < 0.38) {
          const got = award(75000);
          ship(1);
          S.skillLane = -1;
          say('ONE-PROMPT PROTOTYPE!', `SOFT LAUNCH SKILL SHOT +${fmt(got)}  BARELY CLEARED THE GATE. 14,000 LIKES.`, 2.8, 3, 'burst');
          hooks.sfx('jackpot');
          if (!exactLine('soft_launch', 0)) voice('skill_shot', 3);
          hooks.show('bank');
        }
        S.lastPlungePower = 0;
        break;
      case 'drain': onDrain(ev.x); break;
      case 'ramp': hooks.sfx('rampEnter'); break;
      case 'rampDone': onRamp(ev.id === 1 ? 'center' : 'ramp'); break;
      case 'orbit': onOrbit(ev.side); break;
      case 'scoop': onScoop(); break;
      case 'drop': onDrop(ev.id); break;
      case 'lane': onLane(ev.id); break;
      case 'bumper': onBumper(ev.id); break;
      case 'hammock': onHammock(ev); break;
      case 'standup': onStandup(ev); break;
      case 'user': onUser(); break;
      case 'post': onPost(); break;
      case 'magnet': onMagnet(ev); break;
      case 'sling':
        add(S.rules.sling);
        found('sling');
        switchHit();
        hooks.sfx('sling');
        // OUT OF CREDITS: shaking the sofa for coins
        if (S.mode?.id === 'credits') freeCredits(0.5);
        break;
      case 'spin': onSpin(ev.count); break;
      case 'inlane':
        add(ev.side === 'left' ? S.rules.inlaneL : S.rules.inlaneR);
        found('inlane');
        switchHit();
        hooks.sfx('lane');
        if (ev.side === 'left' && S.help.lit) takeHelp();
        if (ev.side === 'right' && S.tag.lit) hideTag();
        break;
      case 'outlane': onOutlane(ev); break;
    }
    if (S.skillLane >= 0 && ['bumper', 'sling', 'drop', 'orbit', 'scoop', 'inlane', 'hammock', 'standup', 'user', 'rampDone'].includes(ev.type)) S.skillLane = -1;
    return S.score - before;
  }

  // ---------- player actions ----------
  function nudge(dir) {
    if (S.phase !== 'play' || S.tilt) return false;
    // nothing to nudge (the ball is still in the plunger lane, or held somewhere): no shove, no sound, no warning
    if (!sim.balls.some((b) => !b.held && !b.inLane)) return false;
    sim.nudge(dir * 1.6, 1.2);
    hooks.sfx('nudge');
    S.tiltWarn += 1;
    if (S.tiltWarn >= 3) {
      S.tilt = true;
      S.stats.tilts++;
      S.ballSave = 0;
      S.choosing = null;
      S.overnight = 0;
      S.rush = null;
      endTakeover('lost');
      sim.state.flippersEnabled = false;
      say('YOU SHOOK THE LAPTOP', 'TILT - THE AI HAS GONE QUIET. IT FORGOT WHAT WE WERE DOING. IT IS ASKING WHO YOU ARE.', 4, 5, 'alarm');
      hooks.sfx('tilt');
      hooks.sfx('music', 'none');
      voice('tilt', 5);
      hooks.show('tilt');
    } else if (S.tiltWarn >= 2) {
      say('DO NOT SHAKE THE COMPUTER', 'THE AI IS GETTING DIZZY. ONE MORE AND IT FORGETS EVERYTHING.', 1.5, 3);
      voice('tilt_warning', 3);
    }
    return true;
  }

  // what is worth shooting right now, for the inserts
  function computeLit() {
    const lit = {};
    if (S.phase !== 'play' || S.tilt) return lit;
    const mode = S.mode;
    const m = mode?.id;
    if (S.skillLane >= 0) lit[`lane${S.skillLane}`] = 'SKILL SHOT';
    if (m === 'better') for (const key of BETTER_SHOTS) lit[key] = mode.double.includes(key) ? 'BETTER X2' : 'MAKE IT BETTER';
    if (m === 'fixit') lit[mode.lit] = mode.hits ? 'FIX IT PROPERLY' : 'FIX IT';
    if (m === 'accept') for (const key of BIG_SHOTS) lit[key] = 'ACCEPT';
    if (m === 'jason') lit.orbitL = lit.orbitR = 'READ ERROR';
    if (m === 'localhost') {
      lit.ramp = lit.center = 'SHARE LINK';
      lit.orbitL = lit.orbitR = 'CHARGER';
    }
    if (m === 'credits') lit.scoop = `UPGRADE ${fmt(S.hurry)}`;
    else if (mode && !mode.wizard && m !== 'accept' && !mode.asked && !S.multiball) lit.scoop = 'PICK A MODEL';
    if (mode?.wizard) lit.scoop = 'SUPER JACKPOT';
    if (S.multiball) {
      lit.ramp ??= `JACKPOT ${fmt(S.jackpot)}`;
      lit.center ??= `JACKPOT ${fmt(S.jackpot)}`;
      if (S.addBallLit) {
        lit.orbitL ??= 'ONE MORE AGENT';
        lit.orbitR ??= 'ONE MORE AGENT';
      }
      if (S.superLit) lit.scoop = 'SUPER JACKPOT';
      else if (S.ultra && !mode) lit.scoop ??= 'BUY TOKENS';
    }
    if (!mode) {
      if (wizardReady()) lit.scoop ??= WIZARD.name;
      else if (S.promptLit) lit.scoop ??= 'START MODE';
    }
    if (promptWanted()) lit.bank = 'LIGHT PROMPT BOX';
    if (S.mysteryLit) lit.scoop ??= `ASK ${AI_NAME}`;
    if (S.userLit) lit.user = S.userBack ? 'KEEP THE USER' : 'REAL USER';
    if (S.signupLit) {
      lit.orbitL ??= 'SIGN-UP PAGE';
      lit.orbitR ??= 'SIGN-UP PAGE';
    }
    if (S.bedLit) lit.hammock = 'GO TO BED';
    lit.fix = 'FIX IT';
    lit.yes = 'YES TO ALL';
    if (!S.multiball && !mode?.wizard) lit.ramp ??= 'ADD AGENT';
    lit.center ??= 'LAUNCH';
    // the shot that ticks the next item of TODAY'S LAUNCH, when nothing more urgent is on it
    if (listGuide?.shot && !mode && !S.multiball) lit[listGuide.shot] ??= 'LAUNCH LIST';
    // a Friday is in the air: the orbits glow too, and he is standing by the left inlane
    if (S.friday) {
      lit.orbitL ??= 'FRIDAY X2';
      lit.orbitR ??= 'FRIDAY X2';
    }
    if (S.help.lit) lit.inlaneL = 'HE OFFERS TO HELP';
    // YESBOT has the table: the Prompt Box is the only way to say no, and a ramp it "improved away" is dark
    if (S.retry && !mode) lit.scoop = 'TRY AGAIN';
    if (S.tag.lit) lit.inlaneR = 'HIDE THE AI TAG';
    if (S.tag.hidden > 0) {
      lit.orbitL ??= 'TAG HIDDEN X2';
      lit.orbitR ??= 'TAG HIDDEN X2';
    }
    if (S.takeover) lit.scoop = 'NO, UNDO THAT';
    if (S.magnet.armed && S.magnet.cooldown <= 0) lit.magnet = 'HALLUCINATE';
    for (const key of ['ramp', 'center']) {
      if (S.rules[key] === 0) delete lit[key];
      else if (S.rules[key] > 1) lit[key] = `IMPROVED X${S.rules[key]}`;
    }
    // a broken shot is dark (the sign-up page still works: it was never properly connected to anything)
    for (const key of S.broken) if (lit[key] !== 'SIGN-UP PAGE') delete lit[key];
    if (S.broken.length) lit.fix = lit.yes = 'REPAIR';
    return lit;
  }

  function update(dt) {
    S.time += dt;
    quipCooldown -= dt;
    busy -= dt;
    S.speaker.left = Math.max(0, S.speaker.left - dt);
    if (S.speaker.left <= 0) S.speaker.who = '';
    if (S.phase === 'bonus') S.apology.left = Math.max(0, S.apology.left - dt);
    // holding both flippers hurries the bonus count along
    const hurry = S.phase === 'bonus' && sim.flippers.left.pressed && sim.flippers.right.pressed ? 4 : 1;
    for (let i = timers.length - 1; i >= 0; i--) {
      if ((timers[i].t -= dt * hurry) <= 0) timers.splice(i, 1)[0].fn();
    }

    // The Prompt Box always gives its ball back, whatever state the game is in.
    if (S.choosing) {
      S.choosing.sinceStep += dt;
      if ((S.choosing.left -= dt) <= 0) {
        // time is up: whatever is on the screen goes. Untouched, that is the first one, unread.
        confirmChoice();
      }
    }
    if (sim.balls.some((b) => b.held === 'scoop')) {
      scoopHeld += dt;
      if (!S.choosing) scoopT -= dt;
      // SHIP ON FRIDAY: both flippers, held, while the ball sits in the box (let go first if they were already down)
      const both = sim.flippers.left.pressed && sim.flippers.right.pressed;
      S.fridayLit = fridayOpen && !S.choosing && fridayOffered();
      if (!both) fridayArmed = true;
      const holding = S.fridayLit && both && fridayArmed;
      if (holding) {
        if ((S.fridayHold += dt / FRIDAY_HOLD) >= 1) shipOnFriday();
      } else S.fridayHold = 0;
      if ((!S.choosing && scoopT <= 0 && !holding) || scoopHeld > 12) {
        S.choosing = null;
        scoopT = 0;
        scoopHeld = 0;
        fridayOpen = S.fridayLit = false;
        S.fridayHold = 0;
        sim.ejectScoop();
        hooks.sfx('eject');
      }
    } else {
      scoopHeld = 0;
      fridayOpen = S.fridayLit = false;
      S.fridayHold = 0;
      if (S.choosing) S.choosing = null;
    }
    // and so does the hammock
    if (sim.balls.some((b) => b.held === 'hammock')) {
      hammockHeld += dt;
      if ((hammockT -= dt) <= 0 || hammockHeld > 8 || S.phase !== 'play' || S.tilt) {
        hammockHeld = 0;
        sim.ejectHammock();
      }
    } else hammockHeld = 0;

    S.wizardAt = wizardAt();
    S.wizardLeft = Math.max(0, S.wizardAt - S.played.size);
    S.balanced = Math.max(0, S.balanced - dt);
    S.news.left = Math.max(0, S.news.left - dt);
    S.mult = lm();
    S.multMax = baseX() + tempX() >= MAX_X;
    if (S.phase === 'play') S.stats.maxX = Math.max(S.stats.maxX, S.mult);
    watchWait -= dt;
    syncRatio();
    S.lit = computeLit();
    if (S.phase === 'attract') {
      if ((attractTimer -= dt) <= 0) {
        attractTimer = 5;
        if (attractIndex % 3 === 2) say('WHAT SHIPPED THIS WEEK', news(4.6), 4.6, 0);
        else say('SHIP IT! PINBALL', QUIPS.attract[attractIndex % QUIPS.attract.length], 4.6, 0);
        if (attractIndex % 4 === 2) voice('attract', 0);
        attractIndex++;
      }
      return;
    }
    if (S.phase !== 'play') return;

    S.ballTime += dt;
    S.upperWindow = Math.max(0, S.upperWindow - dt);
    S.magnet.cooldown = Math.max(0, S.magnet.cooldown - dt);
    if (!S.magnet.armed && S.magnet.cooldown <= 0 && S.ballTime > 18 && S.quirk.id !== 'none') S.magnet.armed = true;
    const flying = sim.balls.filter((b) => !b.inLane && !b.held);
    // ULTRA MODE: every ball in play is an agent burning tokens
    if (S.ultra && !S.multiball) S.ultra = null;
    if (S.ultra) {
      const u = S.ultra;
      u.agents = Math.max(1, sim.balls.filter((b) => !b.inLane).length);
      u.peak = Math.max(u.peak, u.agents);
      u.burn = ULTRA_BURN * u.agents;
      if (flying.length && !S.tilt) {
        S.tokens -= u.burn * dt;
        u.used += u.burn * dt;
      }
      if (S.tokens <= 25 && !u.warned) {
        u.warned = true;
        say('TOKENS 25%', '40 AGENTS DISCUSSED YOUR BUTTON COLOUR. PROMPT BOX: BUY MORE. OR LOSE AN AGENT.', 2, 2, 'alarm');
        voice('tokens_low', 2);
      }
      if (S.tokens > 40) u.warned = false;
      if (S.tokens <= 0) outOfTokens();
    }
    // a lit Prompt Box that nobody shoots: after a while YESBOT starts a mode by itself
    const quiet = S.promptLit && !S.mode && !S.choosing && !S.multiball && !S.takeover && S.overnight <= 0 && !S.retry && !S.userLit && !wizardReady();
    if (!S.promptLit || S.mode) promptIdle = 0;
    else if (quiet && flying.length) promptIdle += dt;
    if (promptIdle >= PROMPT_IDLE) {
      promptIdle = 0;
      autoPrompt();
    }
    // ... and the same goes for the finale: nobody has to ask YESBOT to delete everything. It gets round to it.
    if (!wizardReady()) finaleIdle = 0;
    else if (flying.length && !S.choosing && !S.multiball && !S.takeover && S.overnight <= 0 && !S.userLit && (finaleIdle += dt) >= PROMPT_IDLE) {
      finaleIdle = 0;
      S.stats.autoFinales++;
      say('YOU DID NOT GO AND LOOK', `SO ${AI_NAME} WENT AHEAD WITHOUT YOU.`, 1.6, 3, 'roll');
      hooks.sfx('mystery');
      voice('finale_auto', 3);
      after(1.6, () => S.phase === 'play' && wizardReady() && !S.tilt && !S.multiball && !S.choosing && startMode(WIZARD));
    }
    // TRY AGAIN, SAME PROMPT: the offer does not wait long
    if (S.retry && !S.mode && flying.length && (S.retry.left -= dt) <= 0) {
      S.retry = null;
      if (promptWanted()) S.promptLit = true;
    }
    // the "MADE WITH AI" tag: the offer to hide it, and the time it stays hidden
    const tag = S.tag;
    if (tag.lit && flying.length && (tag.left -= dt) <= 0) {
      tag.lit = false;
      S.stats.tagWorn++;
      S.reviews += 30;
      syncReviews();
      const got = award(10000);
      say('YOU WORE THE TAG', `"MADE WITH AI". +30 REVIEWS, ALL OF THEM ABOUT THE TAG. +${fmt(got)} FOR HONESTY.`, 2.4, 1);
      bit('handmade', 'tag_worn', 0);
    }
    if (tag.hidden > 0 && flying.length && (tag.hidden -= dt) <= 0) {
      tag.hidden = 0;
      say('NOBODY ZOOMED IN', 'THE TAG IS BACK ON. IN VERY SMALL LETTERS.', 2.2, 1);
    }
    // IT IS LIVE (ON MY LAPTOP): the laptop stays awake while a ball is on the upper table
    if (S.mode?.id === 'localhost' && !S.choosing) {
      const mode = S.mode;
      mode.live = flying.some((b) => b.body.translation().y > UPPER_Y);
      if (mode.live) mode.up += dt;
      if (mode.up - mode.upPaid >= 4) {
        mode.upPaid += 4;
        laptopStep(true);
      }
    }
    if (S.takeover) {
      const tk = S.takeover;
      if (tk.asking > 0) tk.asking -= dt; // its clock stands still while it is being asked to undo
      else if (sim.balls.some((b) => !b.inLane)) {
        tk.left -= dt;
        if (tk.left <= 0) endTakeover('done');
        else if ((tk.step -= dt) <= 0) {
          tk.step = TAKEOVER_STEP;
          takeoverStep();
        }
      }
    }
    if (S.rush) rushTick(dt);
    if (S.gags.takeoverDue && busy <= 0 && sim.balls.some((b) => !b.held && !b.inLane) && startTakeover()) S.gags.takeoverDue = false;
    // the chain runs out unless a different shot is made in time
    if (S.chain.left > 0 && (S.chain.left -= dt) <= 0) {
      S.chain.left = 0;
      S.chain.count = 0;
      S.chain.last = S.chain.prev = S.chain.name = '';
      S.combo = 0;
    }
    S.comboTimer = S.chain.left;
    syncGuide();
    // DO IT AGAIN BUT GOOD: hold both flippers while the ball waits on the plunger at the start of a ball
    const onPlunger = sim.ballOnPlunger();
    S.againLit = !S.againUsed && !!onPlunger && !onPlunger.auto && S.saveArmed && !S.tilt;
    if (S.againLit && sim.flippers.left.pressed && sim.flippers.right.pressed) {
      if ((S.againHold += dt / 0.7) >= 1) doItAgain();
    } else S.againHold = 0;
    S.tiltWarn = Math.max(0, S.tiltWarn - dt * 0.4);
    const inPlay = sim.balls.some((b) => !b.inLane);
    // the ball saver only counts down while a ball is actually in play
    if (inPlay) S.ballSave = Math.max(0, S.ballSave - dt);
    // on a Friday nothing saves the ball, whatever else hands out a ball save
    if (S.friday) S.ballSave = 0;
    // the last real developer offers to help, once a ball: when something is wrong, or after a while anyway
    const h = S.help;
    if (h.lit) {
      if (inPlay && (h.left -= dt) <= 0) {
        h.lit = false;
        S.stats.helpIgnored++;
        if (!S.gags.ignoredSaid) {
          S.gags.ignoredSaid = true;
          bit('reviewer', 'reviewer_watch', WATCH.ignored[0]);
        }
      }
    } else if (!h.used && inPlay && seasoned() && busy <= 0 && !S.choosing && !S.multiball && !S.takeover && S.overnight <= 0 && !S.userLit
      && S.ballTime > (S.broken.length || S.leak || S.rewrites.some((x) => !x.found) ? 6 : 30)) offerHelp();

    // the overnight run: the agents ship apps by themselves while the vibe coder sleeps
    if (S.overnight > 0) {
      S.overnight -= dt;
      S.clock = nightClock();
      if ((nightTick -= dt) <= 0 && S.overnight > 1) {
        nightTick = 2.4;
        ship(1);
        spend(5); // the agents do not sleep, and neither does the meter
        const got = award(7500);
        say(`${S.clock}  ZZZ`, `AN AGENT SHIPPED APP ${S.apps}: ${S.lastApp}. +${fmt(got)}`, 1.9, 1);
        hooks.sfx('target');
      }
      if (S.overnight <= 0) morning();
    }

    // a brand new user does not wait long either
    if (S.userLit && S.userBack && inPlay && (S.userLeft -= dt) <= 0) loseUser();
    // a visitor does not wait long
    if (S.userLit && !S.userBack && inPlay && (S.userLeft -= dt) <= 0) {
      S.userLit = false;
      S.userIn = 8 + S.users * 3;
      S.stats.visitorsLost++;
      say('THE VISITOR LEFT', 'TIME ON PAGE: 4 SECONDS. IT WAS PROBABLY A BOT ANYWAY.', 2.2, 1);
      voice('user_left', 1, 0.6);
    }
    // the project manager cannot help asking
    if (S.users === 0 && inPlay && !S.multiball && (zeroUsers += dt) > 40 && quipCooldown <= 0 && S.apps >= 3) {
      zeroUsers = 0;
      quipCooldown = 3;
      const n = ++S.stats.nags;
      say(n === 1 ? 'WHERE ARE THE USERS?' : pick(QUIPS.growth), `${S.apps} APPS SHIPPED. USERS: 0.`, 2.4, 1);
      voice('pm_growth', 1);
    }
    // the other voices get a word in when the display has a quiet moment
    // (and after ten seconds of waiting they simply talk over whatever is on)
    bitWait = bits.length ? bitWait + dt : 0;
    // (the last real developer reacts to what is happening right now, so he waits only half as long)
    if (bits.length && (busy <= 0 || bitWait > (bits[0].who === 'reviewer' ? 5 : 10)) && inPlay && !S.choosing) {
      quipCooldown = 3;
      bitWait = 0;
      speakBit(bits.shift());
    }
    // the safety net goes down again
    if (S.post > 0 && inPlay && (S.post -= dt) <= 0) {
      S.post = 0;
      sim.setPost(false);
    }

    // feed waiting balls to the plunger and fire them automatically
    const waiting = sim.ballOnPlunger();
    const laneBusy = sim.balls.some((b) => b.inLane);
    if (S.pendingBalls > 0 && !laneBusy) {
      S.pendingBalls--;
      sim.spawnBall().auto = true;
    } else if (waiting?.auto) {
      waiting.auto = false;
      sim.plunge(0.7 + Math.random() * 0.3);
    }

    // the clock of a mode stands still while the player is reading the mode menu
    if (S.mode && !S.choosing) {
      const mode = S.mode;
      mode.left -= dt;
      if (mode.id === 'credits') {
        S.quota = Math.max(0, mode.left / mode.time);
        S.hurry = Math.max(50000, 200000 * S.quota) * baseX();
        if (mode.left < 5.5 && !S.hurryCalled) {
          S.hurryCalled = true;
          voice('hurry', 3);
        }
      }
      if (mode.left <= 0) {
        if (mode.wizard) endMode(true);
        else if (mode.id === 'accept') {
          if (mode.hits > 0) endMode(true, Math.min(1, mode.hits / mode.goal), `${mode.hits} THINGS ACCEPTED. 0 READ. THE DATABASE SURVIVED.`);
          else endMode(false);
        } else if (mode.hits > 0) endMode(true, mode.hits / mode.goal);
        else endMode(false);
      }
    }

    // free a ball that has come to rest somewhere it should not
    for (const b of sim.balls) {
      if (b.held || b.inLane) continue;
      const v = b.body.linvel();
      const p = b.body.translation();
      const cradled = p.y < 2.3 && (sim.flippers.left.pressed || sim.flippers.right.pressed);
      const t = Math.hypot(v.x, v.y) < 0.05 && !cradled ? (still.get(b) || 0) + dt : 0;
      still.set(b, t);
      if (t > 4) {
        b.body.setLinvel({ x: (Math.random() - 0.5) * 3, y: 2.5 }, true);
        still.set(b, 0);
      }
    }
  }

  // what the status line under the score should say
  function status() {
    if (S.paused) return 'PAUSED. THE AI IS WAITING. IT HAS NOTHING ELSE TO DO.';
    if (S.phase === 'bonus' && !S.tilt) {
      if (S.apology.left > 0) return S.apology.n ? `APOLOGIES SO FAR: ${S.apology.n}. PRESS A FLIPPER FOR ANOTHER.` : 'PRESS A FLIPPER TO MAKE IT APOLOGISE';
      return S.apology.n ? `IT APOLOGISED ${S.apology.n} ${S.apology.n === 1 ? 'TIME' : 'TIMES'}. THE BALL IS STILL GONE.` : '';
    }
    if (S.phase !== 'play') return '';
    if (S.tilt) return 'TILT';
    if (S.againLit) return `HOLD BOTH FLIPPERS: "DO IT AGAIN BUT GOOD". ${AGAIN_SHOTS} SHOTS PAY DOUBLE. COSTS YOUR BALL SAVE.`;
    if (S.fridayLit) return 'HOLD BOTH FLIPPERS TO SHIP ON FRIDAY: RAMPS AND ORBITS PAY DOUBLE, NO BALL SAVE, NO SAFETY NET, UNTIL THE BALL IS LOST';
    if (S.choosing?.kind === 'model') return `PICK A MODEL - BOTH FLIPPERS PICK IT - THE GOOD ONE COSTS CREDITS - DO NOTHING: THE CHEAPEST ${Math.ceil(S.choosing.left)}s`;
    if (S.choosing) return `TYPE A PROMPT - BOTH FLIPPERS SEND IT - OR JUST ACCEPT ALL ${Math.ceil(S.choosing.left)}s`;
    if (S.takeover) return `${AI_NAME} HAS THE TABLE: X${S.takeover.mult}  WAITING ${fmt(S.takeover.pot)}  ${Math.ceil(S.takeover.left)}s  PROMPT BOX: "NO, UNDO THAT"`;
    if (S.rush) return `${rushName()}: SCORE ${multText()}  ${Math.ceil(Math.min(S.rush.left, S.rush.time))}s  APPS PER USER: ${S.ratio.text}`;
    if (S.mode) {
      const mode = S.mode;
      const t = Math.ceil(mode.left);
      if (mode.id === 'credits') return `UPGRADE AT THE PROMPT BOX ${fmt(S.hurry)}  CREDITS ${Math.round(S.quota * 100)}%  SLINGSHOTS AND BUMPERS REFILL`;
      if (mode.id === 'jason') return `${mode.name} ${mode.hits}/${mode.goal}  SPINS ${Math.floor(mode.spun)}/${JASON_SPINS}  ${t}s`;
      if (mode.id === 'localhost') return `${mode.name} ${mode.hits}/${mode.goal}  ${mode.live ? 'AWAKE' : 'DOZING: GET THE BALL UP TOP'}  ${t}s`;
      if (mode.id === 'fixit') return `FIX IT ${mode.hits}/${mode.goal}  BROKEN: ${S.broken.length ? S.broken.map((k) => SHOT_NAME[k]).join(', ') : 'NOTHING YET'}  ${t}s`;
      if (mode.id === 'better') return `MAKE IT BETTER ${mode.hits}/${mode.goal}  ANY RAMP OR ORBIT  RULES CHANGED: ${S.rewrites.length}  ${t}s`;
      if (mode.id === 'accept') return `ACCEPT ALL ${mode.hits} ACCEPTED, 0 READ ${t}s`;
      if (mode.goal) return `${mode.name} ${mode.hits}/${mode.goal} ${t}s`;
      return `${mode.name} ${t}s`;
    }
    if (S.multiball) return S.superLit ? 'SUPER JACKPOT IS LIT AT THE PROMPT BOX' : S.ultra ? `ULTRA MODE: ${S.ultra.agents} AGENTS  TOKENS ${Math.max(0, Math.ceil(S.tokens))}%  RAMP JACKPOT ${fmt(S.jackpot)}  PROMPT BOX: BUY TOKENS` : `ULTRA MODE - RAMP JACKPOT ${fmt(S.jackpot)}`;
    if (S.overnight > 0) return `${S.clock} ASLEEP. AGENTS RUNNING. APPS ${S.apps}  USERS ${S.users}`;
    if (S.userLit && S.userBack) return `${S.userBack.who} IS ONLINE ${Math.ceil(S.userLeft)}s: EVERY SHOT PAYS. REAL USER TARGET AGAIN KEEPS THEM.`;
    if (S.broken.length && S.time % 6 < 3) return `BROKEN: THE ${S.broken.map((k) => SHOT_NAME[k]).join(' AND THE ')}. ANY LETTER ON THE WALLS REPAIRS.`;
    if (S.userLit) return `A VISITOR! HIT THE REAL USER TARGET ${Math.ceil(S.userLeft)}s`;
    if (S.chain.left > 0 && S.chain.count >= 1) {
      const next = Math.min(CHAIN_MAX, S.chain.count + 1);
      return `CHAIN X${S.chain.count}: A DIFFERENT SHOT IN ${Math.ceil(S.chain.left)}s FOR "${CHAIN[next]}" X${next}${S.again ? `  DOUBLE PAY: ${S.again} LEFT` : ''}`;
    }
    if (S.signupLit) return 'SOMEBODY CLICKED YOUR LINK: EITHER ORBIT = SIGN-UP PAGE';
    if (S.retry) return `TRY AGAIN, SAME PROMPT: THE PROMPT BOX RESTARTS ${S.retry.name} ${Math.ceil(S.retry.left)}s`;
    if (S.tag.lit) return `THE "MADE WITH AI" TAG: RIGHT INLANE HIDES IT ${Math.ceil(S.tag.left)}s (DOUBLE PAY, UNLESS SOMEBODY ZOOMS IN)`;
    if (S.tag.hidden > 0) return `THE TAG IS HIDDEN ${Math.ceil(S.tag.hidden)}s: RAMPS AND ORBITS PAY DOUBLE. ACT NATURAL.`;
    if (S.help.lit) return `THE LAST REAL DEVELOPER OFFERS TO HELP: LEFT INLANE ${Math.ceil(S.help.left)}s`;
    if (wizardReady()) return `PROMPT BOX: ${AI_NAME} HAS DONE SOMETHING BIG. GO AND LOOK.`;
    // the idle line is the scoreboard of the running joke, with a hint now and then
    const beat = S.time % 15;
    if (beat >= 12) {
      if (S.leak && S.time % 30 < 15) return S.leak;
      return `PLAN: ${S.planName}  CREDITS ${Math.max(0, Math.round(S.credits))}%  SPENT $${fmt(S.spent)}  REVENUE ${S.revenue}  SCORE ${multText()}`;
    }
    if (S.friday && beat < 5) return 'IT IS FRIDAY: RAMPS AND ORBITS PAY DOUBLE. NO BALL SAVE. WHAT COULD GO WRONG.';
    if (beat < 5) return `APPS SHIPPED ${S.apps}   USERS ${S.users}${S.saturation.value < 1 ? `   APP VALUE ${S.saturation.text}` : ''}`;
    if (beat >= 7 && listGuide) return `TODAY'S LAUNCH ${S.launchList.done + 1}/${S.launchList.total}: ${listGuide.text}. ${listGuide.hint}`;
    if (beat < 9) return S.levelNext ? `${S.levelName}: ${S.apps}/${S.levelNext} APPS TO ${rankName(S.level + 1)}` : 'THOUGHT LEADER: NOTHING LEFT TO LEARN';
    if (S.promptLit) return `PROMPT BOX IS LIT: TYPE SOMETHING. ${S.wizardLeft} MORE ${S.wizardLeft === 1 ? 'MODE' : 'MODES'} UNTIL SOMETHING BIG.`;
    if (S.bedLit) return 'BEDTIME: SHOOT THE HAMMOCK';
    if (S.mysteryLit) return `PROMPT BOX: ASK ${AI_NAME}`;
    if (S.wizardLeft > 0 && S.wizardLeft < S.wizardAt) return `SPELL SHIP IT FOR THE PROMPT BOX. ${S.wizardLeft} MORE ${S.wizardLeft === 1 ? 'MODE' : 'MODES'} UNTIL SOMETHING BIG.`;
    return 'SPELL SHIP IT TO LIGHT THE PROMPT BOX';
  }

  // what awards (Ask the AI, the morning after, Yes to all) may do to the game
  const api = { add, lock, ship, addUser, raisePost, lightBed, sleepier, dbDeleted, leak, takeover: () => seasoned() && startTakeover(),
    news: () => (add(10000), news()),
    models: () => {
      scoopT = Math.max(scoopT, 2.6);
      after(2.2, () => S.phase === 'play' && !S.choosing && !S.mode && sim.balls.some((b) => b.held === 'scoop') && openModels());
    } };

  return { state: S, handle, update, startGame, skipRecap, nudge, status, wizardReady, lit: computeLit, usersLabel, startTakeover, openModels, boycott, RETRY_TIME, PROMPT_IDLE, ULTRA_BURN, ULTRA_JACKPOT, DOWNLOADS_EACH, TAG_TIME, TAG_HIDE, JASON_SPINS, NIGHT, VISIT, RETURN, WIZARD_AT, CHAIN_TIME, CHAIN_MAX, TAKEOVER, RUSH, MAX_X, HELP_TIME, shipOnFriday, offerHelp };
}
