import { createRequire } from "node:module";
import { test, before, after, beforeEach } from "node:test";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_host_1";
const BOB_UID = "bob_friend_2";
const CHARLIE_UID = "charlie_3";
const TUTOR_UID = "tutor_radwan";
const TUTOR_EMAIL = "radwana423@gmail.com";
const ROOM_CODE = "LINGO7";

const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

function sampleProfile(uid, name, ts, overrides = {}) {
  return {
    userId: uid,
    displayName: name,
    learningLevel: "B2",
    xp: 120,
    streak: 2,
    quizzesHosted: 1,
    quizzesPlayed: 3,
    cardsMastered: 4,
    sessionsCompleted: 1,
    audiobooksFinished: 1,
    weeklyWordsMastered: 25,
    bestLiveQuizScore: 0,
    earnedBadges: [],
    teamId: "",
    teamName: "",
    lastActiveEpochDay: 20500,
    createdAt: ts,
    updatedAt: ts,
    ...overrides,
  };
}

function sampleQuestion() {
  return {
    prompt: "What does 'break the ice' mean?",
    options: [
      "Start a friendly conversation",
      "Cancel a meeting suddenly",
      "Lose your temper",
      "Fix a broken freezer",
    ],
    correctIndex: 0,
    timeLimitSec: 20,
    tip: "Used when meeting new people or easing tension.",
  };
}

function sampleCard(term = "Get the hang of") {
  return {
    term,
    phonetic: "/ɡɛt ðə hæŋ ʌv/",
    partOfSpeech: "Idiom",
    meaning: "Learn how to do something skillfully after practice.",
    example: "At first phrasal verbs feel tricky, but you'll get the hang of them!",
    teachingTip: "Ask friends what skill took them a week to get the hang of.",
  };
}

test("Unauthenticated users cannot read or write protected collections or list rooms", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const ts = new Date(Date.now() - 1000);
  await assertFails(unauthDb.collection("users").doc(ALICE_UID).get());
  await assertFails(unauthDb.collection("quiz_rooms").get());
  await assertFails(unauthDb.collection("arcade_rooms").get());
  await assertFails(unauthDb.collection("speaking_rooms").get());
  await assertFails(unauthDb.collection("teams").where("visibility", "==", "CLUB").get());
  await assertFails(
    unauthDb.collection("users").doc(ALICE_UID).set(sampleProfile(ALICE_UID, "Anon", ts))
  );
  await assertFails(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).set({
      hostUid: "guest_fake_host_01",
      hostName: "Anon",
      quizTitle: "Unauthorized Room",
      cefrLevel: "B1",
      status: "LOBBY",
      currentQuestionIndex: 0,
      questionStartedAtMs: 0,
      questions: [sampleQuestion()],
      leaderboard: [],
      createdAt: ts,
      updatedAt: ts,
    })
  );
});

test("User profile: owner create, partial update, shadow field prevention, and cross-user denial", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const created = new Date(Date.now() - 10000);

  // User cannot spoof someone else's UID
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).set(
      sampleProfile(BOB_UID, "Alice", created)
    )
  );

  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).set(sampleProfile(ALICE_UID, "Alice", created))
  );

  // Partial update of learningLevel, badges, evidence, and stats succeeds
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).update({
      learningLevel: "A2",
      xp: 200,
      sessionsCompleted: 2,
      audiobooksFinished: 2,
      weeklyWordsMastered: 45,
      bestLiveQuizScore: 1450,
      earnedBadges: ["FIRST_WEEKLY_SESSION", "LIVE_QUIZ_HIGH_SCORE"],
      pinnedEvidenceIds: ["clue_1"],
      teamId: "team_falcons",
      teamName: "B2 Falcons",
      lastActiveEpochDay: 20501,
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // Cannot escalate / inject arbitrary accountRole field
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      accountRole: "TUTOR",
      updatedAt: new Date(Date.now() - 900),
    })
  );

  // Shadow update with ghost field fails
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      xp: 300,
      isAdmin: true,
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Immutable createdAt change fails
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      createdAt: new Date(Date.now() - 500),
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Other users cannot read, list, or mutate Alice's profile
  const charlieDb = testEnv.authenticatedContext(CHARLIE_UID).firestore();
  await assertFails(charlieDb.collection("users").doc(ALICE_UID).get());
  await assertFails(charlieDb.collection("users").get());
  await assertFails(bobDb.collection("users").doc(ALICE_UID).update({ xp: 999, updatedAt: new Date(Date.now() - 500) }));
});

test("User subcollections (session_history, weekly_progress): owner reads/writes, others denied", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const created = new Date(Date.now() - 10000);

  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).set(sampleProfile(ALICE_UID, "Alice", created))
  );
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("session_history").doc("rec_1").set({
      activityType: "WEEKLY_SESSION",
      title: "Week 1 • Session 1",
      cefrLevel: "A2",
      score: 60,
      accuracyPct: 92,
      wordsPracticed: 67,
      durationMinutes: 18,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("weekly_progress").doc("week_1").set({
      weekNumber: 1,
      masteredWordIds: ["w1_001", "w1_002"],
      completedSessions: [1],
      gamesPlayed: 2,
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(aliceDb.collection("users").doc(ALICE_UID).collection("session_history").get());
  await assertSucceeds(aliceDb.collection("users").doc(ALICE_UID).collection("weekly_progress").get());

  // Other users cannot inspect or write Alice's private subcollections
  await assertFails(bobDb.collection("users").doc(ALICE_UID).collection("session_history").get());
  await assertFails(bobDb.collection("users").doc(ALICE_UID).collection("weekly_progress").get());
  await assertFails(
    bobDb.collection("users").doc(ALICE_UID).collection("session_history").doc("rec_2").set({
      activityType: "QUIZ",
      title: "Injected",
      cefrLevel: "B1",
      score: 100,
      accuracyPct: 100,
      wordsPracticed: 5,
      durationMinutes: 3,
      createdAt: created,
      updatedAt: created,
    })
  );
});

test("Team contributions & club content: visibility filters, author ownership, and immutability", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const ts = new Date(Date.now() - 5000);

  await assertSucceeds(
    aliceDb.collection("team_contributions").doc("contrib_1").set({
      visibility: "CLUB",
      userId: ALICE_UID,
      teamId: "team_falcons",
      teamName: "B2 Falcons",
      playerName: "Alice",
      avatarColor: "INDIGO",
      points: 350,
      title: "Phrasal Verb Relay",
      gameMode: "LIVE_QUIZ",
      cefrLevel: "B2",
      accuracyPct: 95,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertSucceeds(bobDb.collection("team_contributions").where("visibility", "==", "CLUB").get());
  await assertFails(bobDb.collection("team_contributions").get());
  await assertFails(bobDb.collection("team_contributions").doc("contrib_1").update({ points: 9999, updatedAt: ts }));
  await assertFails(bobDb.collection("team_contributions").doc("contrib_1").delete());
  await assertSucceeds(aliceDb.collection("team_contributions").doc("contrib_1").delete());
});

test("Custom flashcards (create, update, delete) and card mastery review tracking", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const created = new Date(Date.now() - 10000);

  // Create custom deck
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("custom_decks").doc("deck_1").set({
      title: "Coffee Shop Talk",
      cefrLevel: "B1",
      cards: [sampleCard("Get the hang of")],
      createdAt: created,
      updatedAt: created,
    })
  );

  // Update custom deck (add another card & change title; preserve createdAt)
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("custom_decks").doc("deck_1").update({
      title: "Coffee Shop & Travel Idioms",
      cefrLevel: "B2",
      cards: [sampleCard("Get the hang of"), sampleCard("Call it a day")],
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // Reject empty cards array on update
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("custom_decks").doc("deck_1").update({
      cards: [],
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Card mastery create + reviewCount increment update
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("card_mastery").doc("deck_1_0").set({
      deckId: "deck_1",
      mastered: false,
      reviewCount: 1,
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("card_mastery").doc("deck_1_0").update({
      mastered: true,
      reviewCount: 2,
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Bob cannot update or delete Alice's deck
  await assertFails(bobDb.collection("users").doc(ALICE_UID).collection("custom_decks").doc("deck_1").delete());

  // Alice can delete her deck
  await assertSucceeds(aliceDb.collection("users").doc(ALICE_UID).collection("custom_decks").doc("deck_1").delete());
});

test("Legacy admins collection is completely denied", async () => {
  const tutorDb = testEnv.authenticatedContext(TUTOR_UID, {
    email: TUTOR_EMAIL,
    email_verified: true,
  }).firestore();
  const ts = new Date(Date.now() - 5000);
  await assertFails(tutorDb.collection("admins").doc(BOB_UID).get());
  await assertFails(
    tutorDb.collection("admins").doc(BOB_UID).set({
      uid: BOB_UID,
      grantedByUid: TUTOR_UID,
      label: "Admin",
      createdAt: ts,
      updatedAt: ts,
    })
  );
});

test("Teams and chat messages: filtered queries, hub vs team creation, role enforcement, pinning, and moderation", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const ts = new Date(Date.now() - 5000);

  // Invalid channelKind is rejected
  await assertFails(
    aliceDb.collection("teams").doc("hub_bad").set({
      visibility: "CLUB",
      name: "Bad Hub",
      cefrLevel: "B2",
      motto: "Invalid kind",
      accentColor: "INDIGO",
      leaderUid: ALICE_UID,
      leaderName: "Alice",
      channelKind: "TEACHER_HUB",
      memberCount: 1,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Signed-in user can create CLUB lounge or TEAM squad
  await assertSucceeds(
    aliceDb.collection("teams").doc("club_lounge").set({
      visibility: "CLUB",
      name: "Global Club Lounge",
      cefrLevel: "B2",
      motto: "Practice English together",
      accentColor: "INDIGO",
      leaderUid: ALICE_UID,
      leaderName: "Alice",
      channelKind: "CLUB",
      memberCount: 1,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertSucceeds(
    aliceDb.collection("teams").doc("team_alpha").set({
      visibility: "CLUB",
      name: "B2 Falcons",
      cefrLevel: "B2",
      motto: "Practice daily!",
      accentColor: "CORAL",
      leaderUid: ALICE_UID,
      leaderName: "Alice",
      channelKind: "TEAM",
      memberCount: 1,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertSucceeds(bobDb.collection("teams").where("visibility", "==", "CLUB").get());
  await assertFails(bobDb.collection("teams").get());

  // Valid player message succeeds; spoofing LEADER by non-leader fails
  await assertSucceeds(
    bobDb.collection("teams").doc("team_alpha").collection("messages").doc("msg_1").set({
      teamId: "team_alpha",
      senderUid: BOB_UID,
      senderName: "Bob",
      senderTeamName: "B2 Falcons",
      senderRole: "PLAYER",
      text: "Hey team, ready for tonight's session?",
      pinned: false,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertFails(
    bobDb.collection("teams").doc("team_alpha").collection("messages").doc("msg_spoof").set({
      teamId: "team_alpha",
      senderUid: BOB_UID,
      senderName: "Bob",
      senderTeamName: "B2 Falcons",
      senderRole: "LEADER",
      text: "Fake leader",
      pinned: false,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Team leader Alice can send pinned LEADER message and pin existing message; Bob cannot pin
  await assertSucceeds(
    aliceDb.collection("teams").doc("team_alpha").collection("messages").doc("msg_leader").set({
      teamId: "team_alpha",
      senderUid: ALICE_UID,
      senderName: "Alice",
      senderTeamName: "B2 Falcons",
      senderRole: "LEADER",
      text: "Welcome squad! Let's review phrasal verbs.",
      pinned: true,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    aliceDb.collection("teams").doc("team_alpha").collection("messages").doc("msg_1").update({
      pinned: true,
      updatedAt: new Date(Date.now() - 1000),
    })
  );
  await assertFails(
    bobDb.collection("teams").doc("team_alpha").collection("messages").doc("msg_leader").update({
      pinned: false,
      updatedAt: new Date(Date.now() - 900),
    })
  );
});

test("Multiplayer quiz room: host lifecycle, player join/answer, query alignment, and terminal podium lock", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const charlieDb = testEnv.authenticatedContext(CHARLIE_UID).firestore();
  const created = new Date(Date.now() - 10000);

  await assertSucceeds(
    aliceDb.collection("quiz_rooms").doc(ROOM_CODE).set({
      hostUid: ALICE_UID,
      hostName: "Alice",
      quizTitle: "B2 Phrasal Verbs",
      cefrLevel: "B2",
      status: "LOBBY",
      currentQuestionIndex: 0,
      questionStartedAtMs: 0,
      isStoryline: true,
      questions: [sampleQuestion()],
      leaderboard: [],
      createdAt: created,
      updatedAt: created,
    })
  );

  // Non-boolean isStoryline is rejected on quiz_rooms and custom_quizzes
  await assertFails(
    aliceDb.collection("quiz_rooms").doc("BADST1").set({
      hostUid: ALICE_UID,
      hostName: "Alice",
      quizTitle: "Bad Storyline",
      cefrLevel: "B2",
      status: "LOBBY",
      currentQuestionIndex: 0,
      questionStartedAtMs: 0,
      isStoryline: "yes",
      questions: [sampleQuestion()],
      leaderboard: [],
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("custom_quizzes").doc("story_quiz_1").set({
      title: "Midnight Mystery",
      topic: "Mystery",
      cefrLevel: "B1",
      isStoryline: true,
      questions: [sampleQuestion()],
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("custom_quizzes").doc("story_quiz_bad").set({
      title: "Bad Mystery",
      topic: "Mystery",
      cefrLevel: "B1",
      isStoryline: "nope",
      questions: [sampleQuestion()],
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(aliceDb.collection("quiz_rooms").where("hostUid", "==", ALICE_UID).get());
  await assertFails(aliceDb.collection("quiz_rooms").get());

  await assertSucceeds(
    bobDb.collection("quiz_rooms").doc(ROOM_CODE).collection("players").doc(BOB_UID).set({
      playerUid: BOB_UID,
      roomCode: ROOM_CODE,
      hostUid: ALICE_UID,
      nickname: "Bobby",
      avatarColor: "CORAL",
      score: 0,
      streak: 0,
      lastAnswerIndex: -1,
      lastAnsweredQuestion: -1,
      lastAnswerCorrect: false,
      lastPointsEarned: 0,
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    aliceDb.collection("quiz_rooms").doc(ROOM_CODE).collection("players").where("roomCode", "==", ROOM_CODE).get()
  );
  await assertFails(
    charlieDb.collection("quiz_rooms").doc(ROOM_CODE).collection("players").get()
  );

  // Terminal PODIUM lock rejects further room or player mutations
  await assertSucceeds(
    aliceDb.collection("quiz_rooms").doc(ROOM_CODE).update({
      status: "PODIUM",
      updatedAt: new Date(Date.now() - 500),
    })
  );
  await assertFails(
    bobDb.collection("quiz_rooms").doc(ROOM_CODE).collection("players").doc(BOB_UID).update({
      score: 500,
      updatedAt: new Date(Date.now() - 200),
    })
  );
});

test("In-game live quiz chat: non-guest blocked, valid guest_ actor & signed-in players validated, host spoofing blocked, deletion scoped", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const charlieDb = testEnv.authenticatedContext(CHARLIE_UID).firestore();
  const created = new Date(Date.now() - 10000);

  await assertSucceeds(
    aliceDb.collection("quiz_rooms").doc(ROOM_CODE).set({
      hostUid: ALICE_UID,
      hostName: "Alice",
      quizTitle: "B2 Phrasal Verbs",
      cefrLevel: "B2",
      status: "LOBBY",
      currentQuestionIndex: 0,
      questionStartedAtMs: 0,
      questions: [sampleQuestion()],
      leaderboard: [],
      createdAt: created,
      updatedAt: created,
    })
  );

  // PIN-scoped chat read succeeds for guest participant, unfiltered list fails
  await assertSucceeds(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").where("roomCode", "==", ROOM_CODE).get()
  );
  await assertFails(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").get()
  );

  // Unauthenticated sender without guest_ prefix or spoofing hostSender is blocked
  await assertFails(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").doc("m0_bad").set({
      roomCode: ROOM_CODE,
      senderUid: "anon",
      senderName: "Anon",
      avatarColor: "INDIGO",
      hostSender: false,
      messageType: "TEXT",
      text: "Hello!",
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertFails(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").doc("m0_host_spoof").set({
      roomCode: ROOM_CODE,
      senderUid: "guest_chat_user_1",
      senderName: "Guest Spoofer",
      avatarColor: "INDIGO",
      hostSender: true,
      messageType: "TEXT",
      text: "I am host!",
      createdAt: created,
      updatedAt: created,
    })
  );

  // Valid unauthenticated guest_* sender can post non-host message, but cannot delete messages
  await assertSucceeds(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").doc("m0_guest").set({
      roomCode: ROOM_CODE,
      senderUid: "guest_chat_user_1",
      senderName: "Guest Sara",
      avatarColor: "MINT",
      hostSender: false,
      messageType: "TEXT",
      text: "Ready from mobile!",
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertFails(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").doc("m0_guest").delete()
  );

  // Non-host player cannot spoof hostSender = true
  await assertFails(
    bobDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").doc("m_spoof").set({
      roomCode: ROOM_CODE,
      senderUid: BOB_UID,
      senderName: "Bobby",
      avatarColor: "CORAL",
      hostSender: true,
      messageType: "TEXT",
      text: "Pretending to be host",
      createdAt: created,
      updatedAt: created,
    })
  );

  // Player sends valid TEXT message & REACTION
  await assertSucceeds(
    bobDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").doc("m1").set({
      roomCode: ROOM_CODE,
      senderUid: BOB_UID,
      senderName: "Bobby",
      avatarColor: "CORAL",
      hostSender: false,
      messageType: "TEXT",
      text: "Good luck everyone!",
      createdAt: created,
      updatedAt: created,
    })
  );
  await assertSucceeds(
    bobDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").doc("m2").set({
      roomCode: ROOM_CODE,
      senderUid: BOB_UID,
      senderName: "Bobby",
      avatarColor: "CORAL",
      hostSender: false,
      messageType: "REACTION",
      text: "🔥 On a streak!",
      createdAt: created,
      updatedAt: created,
    })
  );

  // Host sends hostSender = true message
  await assertSucceeds(
    aliceDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").doc("m3").set({
      roomCode: ROOM_CODE,
      senderUid: ALICE_UID,
      senderName: "Alice",
      avatarColor: "INDIGO",
      hostSender: true,
      messageType: "TEXT",
      text: "Round 2 starting in 5 seconds!",
      createdAt: created,
      updatedAt: created,
    })
  );

  // Filtered query aligned with rules succeeds; unfiltered list fails
  await assertSucceeds(
    bobDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").where("roomCode", "==", ROOM_CODE).get()
  );
  await assertFails(
    bobDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").get()
  );

  // Charlie cannot delete Bob's message, but Bob or Host Alice can
  await assertFails(
    charlieDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").doc("m1").delete()
  );
  await assertSucceeds(
    aliceDb.collection("quiz_rooms").doc(ROOM_CODE).collection("messages").doc("m1").delete()
  );
});

test("Scores collection: unauth blocked, owner writes score, cross-user updates denied, global leaderboard list succeeds", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const ts = new Date(Date.now() - 5000);

  // Unauth cannot read or write /scores
  await assertFails(unauthDb.collection("scores").doc("score_1").get());
  await assertFails(unauthDb.collection("scores").get());
  await assertFails(
    unauthDb.collection("scores").doc("score_1").set({
      userId: ALICE_UID,
      playerName: "Alice",
      avatarColor: "INDIGO",
      quizTitle: "Phrasal Verbs Blitz",
      cefrLevel: "B2",
      score: 1800,
      accuracyPct: 95,
      streak: 5,
      gameMode: "LIVE_QUIZ",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Alice cannot forge Bob's userId
  await assertFails(
    aliceDb.collection("scores").doc("score_spoof").set({
      userId: BOB_UID,
      playerName: "Bob",
      avatarColor: "CORAL",
      quizTitle: "Phrasal Verbs Blitz",
      cefrLevel: "B2",
      score: 2500,
      accuracyPct: 100,
      streak: 7,
      gameMode: "LIVE_QUIZ",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Alice creates valid score
  await assertSucceeds(
    aliceDb.collection("scores").doc("score_alice_1").set({
      userId: ALICE_UID,
      playerName: "Alice",
      avatarColor: "INDIGO",
      quizTitle: "Phrasal Verbs Blitz",
      cefrLevel: "B2",
      score: 1800,
      accuracyPct: 95,
      streak: 5,
      gameMode: "LIVE_QUIZ",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Any authenticated user can read global leaderboard
  await assertSucceeds(bobDb.collection("scores").get());
  await assertSucceeds(bobDb.collection("scores").doc("score_alice_1").get());

  // Bob cannot update Alice's score
  await assertFails(
    bobDb.collection("scores").doc("score_alice_1").update({
      score: 10,
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // Alice can update her score
  await assertSucceeds(
    aliceDb.collection("scores").doc("score_alice_1").update({
      score: 2200,
      streak: 6,
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // Bob cannot delete Alice's score, Alice can
  await assertFails(bobDb.collection("scores").doc("score_alice_1").delete());
  await assertSucceeds(aliceDb.collection("scores").doc("score_alice_1").delete());
});

test("Unauthenticated guests (guest_*) can join, play, and leave PIN-addressed Cloud Quiz, Arcade, and Speaking rooms without host tampering", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const ts = new Date(Date.now() - 5000);
  const GUEST_ID = "guest_device_alpha1";

  // 1. Quiz Room (create must start in LOBBY, then host advances to QUESTION)
  await assertFails(
    aliceDb.collection("quiz_rooms").doc("BADVIS1").set({
      visibility: "PRIVATE",
      hostUid: ALICE_UID,
      hostName: "Alice",
      quizTitle: "Invalid Visibility",
      cefrLevel: "B1",
      status: "LOBBY",
      currentQuestionIndex: 0,
      questionStartedAtMs: Date.now() - 2000,
      questions: [sampleQuestion()],
      leaderboard: [],
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    aliceDb.collection("quiz_rooms").doc(ROOM_CODE).set({
      visibility: "CLUB",
      hostUid: ALICE_UID,
      hostName: "Alice",
      quizTitle: "Storyline Case #1",
      cefrLevel: "B1",
      status: "LOBBY",
      currentQuestionIndex: 0,
      questionStartedAtMs: Date.now() - 2000,
      questions: [sampleQuestion()],
      leaderboard: [],
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    bobDb.collection("quiz_rooms").doc(ROOM_CODE).collection("players").doc(BOB_UID).set({
      playerUid: BOB_UID,
      roomCode: ROOM_CODE,
      hostUid: ALICE_UID,
      nickname: "Bob",
      avatarColor: "CORAL",
      score: 0,
      streak: 0,
      lastAnswerIndex: -1,
      lastAnsweredQuestion: -1,
      lastAnswerCorrect: false,
      lastPointsEarned: 0,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    aliceDb.collection("quiz_rooms").doc(ROOM_CODE).update({
      status: "QUESTION",
      questionStartedAtMs: Date.now() - 1500,
      updatedAt: new Date(Date.now() - 1500),
    })
  );

  await assertSucceeds(unauthDb.collection("quiz_rooms").doc(ROOM_CODE).get());
  await assertSucceeds(unauthDb.collection("quiz_rooms").where("visibility", "==", "CLUB").get());
  await assertSucceeds(bobDb.collection("quiz_rooms").where("visibility", "==", "CLUB").get());
  await assertFails(unauthDb.collection("quiz_rooms").get());
  await assertFails(bobDb.collection("quiz_rooms").get());
  await assertFails(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).collection("players").doc("short_bad").set({
      playerUid: "short_bad",
      roomCode: ROOM_CODE,
      hostUid: ALICE_UID,
      nickname: "Bad",
      avatarColor: "INDIGO",
      score: 0,
      streak: 0,
      lastAnswerIndex: -1,
      lastAnsweredQuestion: -1,
      lastAnswerCorrect: false,
      lastPointsEarned: 0,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertSucceeds(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).collection("players").doc(GUEST_ID).set({
      playerUid: GUEST_ID,
      roomCode: ROOM_CODE,
      hostUid: ALICE_UID,
      nickname: "Guest Layla",
      avatarColor: "MINT",
      score: 0,
      streak: 0,
      lastAnswerIndex: -1,
      lastAnsweredQuestion: -1,
      lastAnswerCorrect: false,
      lastPointsEarned: 0,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).collection("players").doc(GUEST_ID).update({
      score: 900,
      streak: 1,
      lastAnswerIndex: 0,
      lastAnsweredQuestion: 0,
      lastAnswerCorrect: true,
      lastPointsEarned: 900,
      updatedAt: new Date(Date.now() - 1000),
    })
  );
  // Guest cannot modify Bob's player doc, advance room phase, or delete the room
  await assertFails(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).collection("players").doc(BOB_UID).update({
      score: 10,
      updatedAt: new Date(Date.now() - 1000),
    })
  );
  await assertFails(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).update({
      status: "REVEAL",
      updatedAt: new Date(Date.now() - 1000),
    })
  );
  await assertFails(unauthDb.collection("quiz_rooms").doc(ROOM_CODE).delete());
  // Guest can leave (delete own guest_* doc)
  await assertSucceeds(
    unauthDb.collection("quiz_rooms").doc(ROOM_CODE).collection("players").doc(GUEST_ID).delete()
  );

  // 2. Arcade Room
  const ARCADE_PIN = "ARC991";
  const initialTeams = [
    { id: "team_a", name: "Team A", accentColor: "INDIGO", motto: "Fast" },
    { id: "team_b", name: "Team B", accentColor: "CORAL", motto: "Smart" },
  ];
  const initialMetrics = {
    team_a: {
      teamId: "team_a",
      teamName: "Team A",
      accentColor: "INDIGO",
      points: 0,
      completedTasks: 0,
      targetTasks: 8,
      attemptedTasks: 0,
      correctTasks: 0,
      accuracyPct: 100,
      streak: 0,
      memberNames: [],
    },
    team_b: {
      teamId: "team_b",
      teamName: "Team B",
      accentColor: "CORAL",
      points: 0,
      completedTasks: 0,
      targetTasks: 8,
      attemptedTasks: 0,
      correctTasks: 0,
      accuracyPct: 100,
      streak: 0,
      memberNames: [],
    },
  };
  await assertSucceeds(
    aliceDb.collection("arcade_rooms").doc(ARCADE_PIN).set({
      visibility: "CLUB",
      roomCode: ARCADE_PIN,
      hostUid: ALICE_UID,
      hostName: "Alice",
      gameMode: "ROCKET",
      gameTitle: "Rocket Fuel",
      status: "LOBBY",
      teamCount: 2,
      targetTasks: 8,
      teams: initialTeams,
      teamMetrics: initialMetrics,
      players: {},
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(unauthDb.collection("arcade_rooms").doc(ARCADE_PIN).get());
  await assertSucceeds(unauthDb.collection("arcade_rooms").where("visibility", "==", "CLUB").get());
  await assertFails(unauthDb.collection("arcade_rooms").get());
  await assertSucceeds(
    unauthDb.collection("arcade_rooms").doc(ARCADE_PIN).update({
      players: {
        [GUEST_ID]: {
          playerUid: GUEST_ID,
          nickname: "Guest Ziad",
          avatarColor: "INDIGO",
          teamId: "team_a",
          points: 120,
          completedTasks: 1,
          correctTasks: 1,
          attemptedTasks: 1,
        },
      },
      teamMetrics: {
        ...initialMetrics,
        team_a: { ...initialMetrics.team_a, points: 120, completedTasks: 1, attemptedTasks: 1, correctTasks: 1, memberNames: ["Guest Ziad"] },
      },
      updatedAt: new Date(Date.now() - 1000),
    })
  );
  // Guest cannot mutate host-only fields in arcade_rooms
  await assertFails(
    unauthDb.collection("arcade_rooms").doc(ARCADE_PIN).update({
      status: "PLAYING",
      updatedAt: new Date(Date.now() - 500),
    })
  );
  await assertSucceeds(
    unauthDb.collection("arcade_rooms").doc(ARCADE_PIN).collection("messages").doc("arc_g_1").set({
      roomCode: ARCADE_PIN,
      senderUid: GUEST_ID,
      senderName: "Guest Ziad",
      avatarColor: "INDIGO",
      hostSender: false,
      messageType: "TEXT",
      text: "Go Team A!",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // 3. Speaking Room
  const SPK_PIN = "SPK882";
  await assertSucceeds(
    aliceDb.collection("speaking_rooms").doc(SPK_PIN).set({
      visibility: "CLUB",
      roomCode: SPK_PIN,
      hostUid: ALICE_UID,
      hostName: "Alice",
      status: "ACTIVE",
      roundNumber: 1,
      totalRounds: 2,
      turnDurationSec: 45,
      cefrFilter: "ALL",
      categoryFilter: "ALL",
      challengeId: "sp_1",
      players: {},
      turns: [],
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(unauthDb.collection("speaking_rooms").doc(SPK_PIN).get());
  await assertSucceeds(unauthDb.collection("speaking_rooms").where("visibility", "==", "CLUB").get());
  await assertFails(unauthDb.collection("speaking_rooms").get());
  await assertSucceeds(
    unauthDb.collection("speaking_rooms").doc(SPK_PIN).update({
      players: {
        [GUEST_ID]: {
          playerUid: GUEST_ID,
          nickname: "Guest Nour",
          avatarColor: "CORAL",
          totalScore: 88,
          turnsPlayed: 1,
          bestTurnScore: 88,
          bonusWordsMatched: 3,
        },
      },
      turns: [
        {
          id: "t_1",
          roundNumber: 1,
          playerUid: GUEST_ID,
          playerName: "Guest Nour",
          totalScore: 88,
          matchedTargetWords: ["schedule"],
        },
      ],
      updatedAt: new Date(Date.now() - 1000),
    })
  );
  // Guest cannot mutate host-only fields in speaking_rooms
  await assertFails(
    unauthDb.collection("speaking_rooms").doc(SPK_PIN).update({
      roundNumber: 2,
      challengeId: "sp_2",
      updatedAt: new Date(Date.now() - 500),
    })
  );
});

test("Visitor logs allow Google/Local check-ins with anti-spoofing while restricting reads & digests strictly to radwana423@gmail.com", async () => {
  const ts = new Date(Date.now() - 1000);
  const DATE_KEY = "2026-12-12";
  const GUEST_VISITOR = "guest_visit_abcdef123456";
  const ALICE_EMAIL = "alice@example.com";

  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv
    .authenticatedContext(ALICE_UID, { email: ALICE_EMAIL, email_verified: true })
    .firestore();
  const unverifiedOwnerDb = testEnv
    .authenticatedContext(TUTOR_UID, { email: TUTOR_EMAIL, email_verified: false })
    .firestore();
  const ownerDb = testEnv
    .authenticatedContext(TUTOR_UID, { email: TUTOR_EMAIL, email_verified: true })
    .firestore();

  const googleVisitId = `${DATE_KEY}__${ALICE_UID}`;
  const localVisitId = `${DATE_KEY}__${GUEST_VISITOR}`;

  // Signed-in Google user can log their own check-in with matching email
  await assertSucceeds(
    aliceDb.collection("visitor_logs").doc(googleVisitId).set({
      dateKey: DATE_KEY,
      visitorId: ALICE_UID,
      authMode: "GOOGLE",
      email: ALICE_EMAIL,
      displayName: "Alice",
      cefrLevel: "B2",
      lastRoute: "home",
      firstSeenAtMs: 1700000000000,
      lastSeenAtMs: 1700000000000,
      visitCount: 1,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Signed-in user cannot spoof someone else's email
  await assertFails(
    aliceDb.collection("visitor_logs").doc(`${DATE_KEY}__${ALICE_UID}`).set({
      dateKey: DATE_KEY,
      visitorId: ALICE_UID,
      authMode: "GOOGLE",
      email: "victim@gmail.com",
      displayName: "Alice",
      cefrLevel: "B2",
      lastRoute: "home",
      firstSeenAtMs: 1700000000000,
      lastSeenAtMs: 1700000000000,
      visitCount: 1,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Unauthenticated local visitor can log with guest_ ID and empty email
  await assertSucceeds(
    unauthDb.collection("visitor_logs").doc(localVisitId).set({
      dateKey: DATE_KEY,
      visitorId: GUEST_VISITOR,
      authMode: "LOCAL",
      email: "",
      displayName: "سارة محلية",
      cefrLevel: "B1",
      lastRoute: "quiz",
      firstSeenAtMs: 1700000001000,
      lastSeenAtMs: 1700000001000,
      visitCount: 1,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Local visitor cannot spoof an email or masquerade as GOOGLE
  await assertFails(
    unauthDb.collection("visitor_logs").doc(`${DATE_KEY}__guest_spoof_1234567890`).set({
      dateKey: DATE_KEY,
      visitorId: "guest_spoof_1234567890",
      authMode: "LOCAL",
      email: "spoof@gmail.com",
      displayName: "Spoofer",
      cefrLevel: "A1",
      lastRoute: "home",
      firstSeenAtMs: 1700000001000,
      lastSeenAtMs: 1700000001000,
      visitCount: 1,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Local visitor can update visitCount & lastRoute for their own guest doc
  await assertSucceeds(
    unauthDb.collection("visitor_logs").doc(localVisitId).update({
      lastRoute: "arcade",
      lastSeenAtMs: 1700000005000,
      visitCount: 2,
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Strictly block reads/lists by non-owners and unverified accounts
  await assertFails(unauthDb.collection("visitor_logs").get());
  await assertFails(unauthDb.collection("visitor_logs").doc(googleVisitId).get());
  await assertFails(aliceDb.collection("visitor_logs").get());
  await assertFails(aliceDb.collection("visitor_logs").doc(googleVisitId).get());
  await assertFails(unverifiedOwnerDb.collection("visitor_logs").get());

  // Verified site owner radwana423@gmail.com can read visitor logs and record email digests
  await assertSucceeds(ownerDb.collection("visitor_logs").where("dateKey", "==", DATE_KEY).get());
  await assertSucceeds(
    ownerDb.collection("visitor_digests").doc(DATE_KEY).set({
      dateKey: DATE_KEY,
      recipientEmail: TUTOR_EMAIL,
      triggeredByEmail: TUTOR_EMAIL,
      triggerMode: "DAILY",
      totalVisitors: 2,
      googleCount: 1,
      localCount: 1,
      totalVisits: 3,
      gmailMessageId: "msg_123",
      status: "SENT",
      sentAtMs: 1700000010000,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertFails(aliceDb.collection("visitor_digests").doc(DATE_KEY).get());
  await assertFails(
    aliceDb.collection("visitor_digests").doc("fake_digest").set({
      dateKey: DATE_KEY,
      recipientEmail: TUTOR_EMAIL,
      triggeredByEmail: TUTOR_EMAIL,
      triggerMode: "MANUAL_HIDDEN",
      totalVisitors: 1,
      googleCount: 0,
      localCount: 1,
      totalVisits: 1,
      status: "SENT",
      sentAtMs: 1700000010000,
      createdAt: ts,
      updatedAt: ts,
    })
  );
});



