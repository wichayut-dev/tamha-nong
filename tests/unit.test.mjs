import test from "node:test";
import assert from "node:assert/strict";
import { encryptPayload, PUSH_HOST_OK } from "../lib/push-server.js";
import { lookSimilarity } from "../lib/photo-check.js";

test("Web Push encryption matches the RFC 8291 example (appendix A)", () => {
  const out = encryptPayload(
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    "BTBZMqHH6r4Tts7J_aSIgg",
    "When I grow up, I want to be a watermelon",
    { asPrivate: Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"), salt: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url") },
  );
  assert.equal(out.toString("base64url"),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

test("push is only sent to real push services", () => {
  assert.ok(PUSH_HOST_OK.test("https://fcm.googleapis.com/fcm/send/abc"));
  assert.ok(PUSH_HOST_OK.test("https://web.push.apple.com/abc"));
  for (const bad of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.example/x", "https://evil.example/https://fcm.googleapis.com/", "https://169.254.169.254/"]) assert.ok(!PUSH_HOST_OK.test(bad), bad);
});

test("photo similarity: same look scores 1, different look scores 0", () => {
  assert.ok(Math.abs(lookSimilarity([0.7, 0.2, 0], [0.7, 0.2, 0]) - 1) < 1e-9);
  assert.equal(lookSimilarity([1, 0], [0, 1]), 0);
  assert.equal(lookSimilarity(null, [1]), null);
});

test("photo check: something that is not a dog or cat is refused", async () => {
  const { decide } = await import("../lib/photo-check.js");
  const heart = { known: true, flat: false, top1Animal: true, animal: 0.92, pet: 0.02, art: false, strong: 0, veryStrong: false, spec: 0.02 };
  assert.equal(decide(heart), "block");
  assert.equal(decide({ ...heart, known: false }), "warn");                               // "other" species still goes to review
  assert.equal(decide({ ...heart, animal: 0.89, pet: 0.38, spec: 0.38 }), "warn");        // tiny dark real dog: review, not refused
  assert.equal(decide({ ...heart, animal: 1, pet: 1, spec: 0.03 }), "warn");              // a cat posted as a dog: review, not refused
  assert.equal(decide({ ...heart, animal: 1, pet: 1, spec: 1, strong: 6 }), "ok");
});
