import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import request from "supertest";
import { createApp } from "../app.js";
import LostFoundItemModel from "../models/LostFoundItem.js";

const issueId = "507f1f77bcf86cd799439011";
const waterIssueId = "507f1f77bcf86cd799439012";
const lostFoundId = "507f1f77bcf86cd799439013";

class FakeIssue {
  static records = new Map();

  static find() {
    return {
      sort: () => ({
        lean: async () => [...FakeIssue.records.values()].sort((a, b) => b.createdAt - a.createdAt)
      })
    };
  }

  static async create(input) {
    const now = new Date();
    const record = {
      ...input,
      _id: input._id || issueId,
      status: "Open",
      votes: 0,
      supportedBy: [],
      statusUpdates: [],
      inProgressAt: null,
      resolvedAt: null,
      transferHistory: [],
      deletedAt: null,
      deletionReason: "",
      photo: input.photo || "",
      createdAt: now,
      updatedAt: now
    };
    FakeIssue.records.set(record._id, record);
    return FakeIssue.document(record);
  }

  static async findByIdAndUpdate(id, update) {
    const record = FakeIssue.records.get(id);
    if (!record) return null;
    record.votes += update.$inc.votes;
    record.updatedAt = new Date();
    return FakeIssue.document(record);
  }

  static async findOneAndUpdate(filter, update) {
    const record = FakeIssue.records.get(filter._id);
    if (
      !record ||
      record.deletedAt ||
      (filter.createdBy?.$ne && record.createdBy === filter.createdBy.$ne) ||
      (typeof filter.createdBy === "string" && String(record.createdBy) !== filter.createdBy) ||
      (filter.supportedBy?.$ne && record.supportedBy.includes(filter.supportedBy.$ne)) ||
      (filter.status && record.status !== filter.status) ||
      (filter.inProgressAt === null && record.inProgressAt !== null) ||
      (filter.deletedAt === null && record.deletedAt !== null)
    ) return null;
    if (update.$inc) record.votes += update.$inc.votes;
    if (update.$addToSet) record.supportedBy.push(update.$addToSet.supportedBy);
    if (update.$set) Object.assign(record, update.$set);
    record.updatedAt = new Date();
    return FakeIssue.document(record);
  }

  static async findOneAndDelete(filter) {
    const record = FakeIssue.records.get(filter._id);
    if (
      !record ||
      String(record.createdBy || "") !== filter.createdBy ||
      record.status !== filter.status ||
      (filter.inProgressAt === null && record.inProgressAt !== null) ||
      record.deletedAt !== filter.deletedAt
    ) return null;
    FakeIssue.records.delete(filter._id);
    return FakeIssue.document(record);
  }

  static async findById(id) {
    const record = FakeIssue.records.get(id);
    return record ? FakeIssue.document(record) : null;
  }

  static async findByIdAndDelete(id) {
    const record = FakeIssue.records.get(id);
    FakeIssue.records.delete(id);
    return record || null;
  }

  static document(record) {
    return {
      ...record,
      async save() {
        this.updatedAt = new Date();
        const saved = { ...this };
        delete saved.save;
        FakeIssue.records.set(this._id, saved);
        return this;
      }
    };
  }
}

class FakeStudent {
  static records = new Map();

  static async findOne({ email }) {
    return FakeStudent.records.get(email) || null;
  }

  static async create(input) {
    const student = { ...input, _id: `student-${FakeStudent.records.size + 1}` };
    FakeStudent.records.set(student.email, student);
    return student;
  }
}

class FakeLostFoundItem {
  static records = new Map();

  static async deleteMany(filter) {
    const cutoff = filter.createdAt.$lte;
    for (const [id, item] of FakeLostFoundItem.records) {
      if (item.type === "found" && !item.expiresAt && new Date(item.createdAt) <= cutoff) {
        FakeLostFoundItem.records.delete(id);
      }
    }
  }

  static find(filter = {}) {
    const expiresAfter = filter.$or?.find((condition) => condition.expiresAt?.$gt)?.expiresAt.$gt;
    const records = [...FakeLostFoundItem.records.values()].filter((item) =>
      !item.expiresAt || !expiresAfter || new Date(item.expiresAt) > expiresAfter
    );
    return {
      sort: () => ({
        limit: () => ({
          lean: async () => records.sort((a, b) => b.createdAt - a.createdAt)
        })
      })
    };
  }

  static async create(input) {
    const ids = [
      lostFoundId,
      "507f1f77bcf86cd799439014",
      "507f1f77bcf86cd799439015"
    ];
    const record = {
      ...input,
      _id: ids[FakeLostFoundItem.records.size] || ids[ids.length - 1],
      createdAt: new Date(),
      updatedAt: new Date()
    };
    FakeLostFoundItem.records.set(record._id, record);
    return FakeLostFoundItem.document(record);
  }

  static async findById(id) {
    const record = FakeLostFoundItem.records.get(id);
    if (!record) return null;
    return FakeLostFoundItem.document(record);
  }

  static document(record) {
    return {
      ...record,
      toObject() {
        const { save, deleteOne, toObject, ...plainRecord } = this;
        return { ...plainRecord };
      },
      async save() {
        this.updatedAt = new Date();
        FakeLostFoundItem.records.set(this._id, this.toObject());
        return this;
      },
      async deleteOne() {
        FakeLostFoundItem.records.delete(this._id);
      }
    };
  }
}

const app = createApp({
  Issue: FakeIssue,
  LostFoundItem: FakeLostFoundItem,
  Student: FakeStudent,
  adminPin: "test-admin-pin",
  departmentPins: { electricity: "ELEC-123" },
  tokenSecret: "test-secret-that-is-long-enough",
  clientUrl: "http://localhost:5173"
});

beforeEach(() => {
  FakeIssue.records.clear();
  FakeLostFoundItem.records.clear();
  FakeStudent.records.clear();
});

test("found reports use a MongoDB TTL index for automatic expiry", () => {
  const expiryIndex = LostFoundItemModel.schema.indexes().find(([keys]) => keys.expiresAt === 1);
  assert.equal(expiryIndex?.[1].expireAfterSeconds, 0);
});

test("lost reports accept the empty found-location default", async () => {
  const lostReport = new LostFoundItemModel({
    type: "lost",
    status: "lost",
    title: "Blue water bottle",
    description: "",
    photo: "data:image/png;base64,aGVsbG8=",
    location: "Library, second floor",
    handoffLocation: "Main office front desk",
    createdBy: "507f1f77bcf86cd799439011"
  });

  await assert.doesNotReject(lostReport.validate());
});

async function registerStudent(email) {
  const { body } = await request(app)
    .post("/api/student/register")
    .send({ email, password: "student-password-123" })
    .expect(201);
  return { token: body.token, email: body.email, auth: { Authorization: `Bearer ${body.token}` } };
}

test("lost and found reports require student sign-in and reveal photos only on item details", async () => {
  const empty = await request(app).get("/api/lost-found").expect(200);
  assert.deepEqual(empty.body, []);

  const report = {
    type: "lost",
    title: "Blue water bottle",
    description: "Metal bottle with a white sticker.",
    photo: "data:image/png;base64,aGVsbG8=",
    location: "Library, second floor",
    handoffLocation: "Main office front desk"
  };
  await request(app).post("/api/lost-found").send(report).expect(401);

  const student = await registerStudent("lostfound@campus.test");
  await request(app)
    .post("/api/lost-found")
    .set(student.auth)
    .send({ ...report, photo: "" })
    .expect(400);

  const created = await request(app)
    .post("/api/lost-found")
    .set(student.auth)
    .send(report)
    .expect(201);
  assert.equal(created.body.title, report.title);
  assert.equal(created.body.photo, report.photo);
  assert.equal(created.body.location, report.location);
  assert.equal("createdBy" in created.body, false);

  const list = await request(app).get("/api/lost-found").expect(200);
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].title, report.title);
  assert.equal("photo" in list.body[0], false);
  assert.equal(list.body[0].description, report.description);
  assert.equal("createdBy" in list.body[0], false);

  const details = await request(app).get(`/api/lost-found/${lostFoundId}`).expect(200);
  assert.equal(details.body.photo, report.photo);
  assert.equal(details.body.description, report.description);
  assert.equal("createdBy" in details.body, false);

  const foundReport = {
    ...report,
    type: "found",
    title: "Found umbrella",
    location: "Student center entrance",
    handoffLocation: "Security desk"
  };
  const found = await request(app)
    .post("/api/lost-found")
    .set(student.auth)
    .send(foundReport)
    .expect(201);
  assert.equal(found.body.type, "found");
  assert.equal(found.body.status, "found");
  assert.equal(found.body.location, foundReport.location);
  assert.equal(found.body.handoffLocation, foundReport.handoffLocation);
  assert.ok(new Date(found.body.expiresAt) > new Date(Date.now() + 23 * 60 * 60 * 1000));
  assert.ok(new Date(found.body.expiresAt) <= new Date(Date.now() + 24 * 60 * 60 * 1000 + 1000));
  const updatedList = await request(app).get("/api/lost-found").expect(200);
  assert.equal(updatedList.body.length, 2);
  assert.equal(updatedList.body.some((item) => item.type === "found"), true);
  const legacyFound = FakeLostFoundItem.records.get("507f1f77bcf86cd799439014");
  legacyFound.expiresAt = null;
  legacyFound.createdAt = new Date(Date.now() - 25 * 60 * 60 * 1000);
  const afterLegacyCleanup = await request(app).get("/api/lost-found").expect(200);
  assert.equal(afterLegacyCleanup.body.length, 1);
  assert.equal(FakeLostFoundItem.records.has(legacyFound._id), false);
  await request(app).get("/api/lost-found/not-an-id").expect(400);
});

test("only report owners can edit or delete while any student can report a lost item found and submitted", async () => {
  const owner = await registerStudent("lost-owner@campus.test");
  const finder = await registerStudent("item-finder@campus.test");
  const report = await request(app)
    .post("/api/lost-found")
    .set(owner.auth)
    .send({
      type: "lost",
      title: "Green notebook",
      description: "A notebook with a campus sticker.",
      photo: "data:image/png;base64,aGVsbG8=",
      location: "Lecture hall 2",
      handoffLocation: "Library desk"
    })
    .expect(201);
  assert.equal(report.body.status, "lost");

  const ownerList = await request(app).get("/api/lost-found").set(owner.auth).expect(200);
  assert.equal(ownerList.body[0].isCreator, true);
  const finderList = await request(app).get("/api/lost-found").set(finder.auth).expect(200);
  assert.equal(finderList.body[0].isCreator, false);

  await request(app)
    .patch(`/api/lost-found/${lostFoundId}`)
    .set(finder.auth)
    .send({ title: "Updated notebook" })
    .expect(403);
  await request(app).delete(`/api/lost-found/${lostFoundId}`).set(finder.auth).expect(403);

  const edited = await request(app)
    .patch(`/api/lost-found/${lostFoundId}`)
    .set(owner.auth)
    .send({ title: "Green notebook updated" })
    .expect(200);
  assert.equal(edited.body.title, "Green notebook updated");
  assert.equal(edited.body.isCreator, true);

  await request(app).patch(`/api/lost-found/${lostFoundId}/found`).send({
    foundLocation: "Science building entrance",
    handoffLocation: "Security desk"
  }).expect(401);
  const markedFound = await request(app)
    .patch(`/api/lost-found/${lostFoundId}/found`)
    .set(finder.auth)
    .send({ foundLocation: "Science building entrance", handoffLocation: "Security desk" })
    .expect(200);
  assert.equal(markedFound.body.status, "submitted");
  assert.equal(markedFound.body.foundLocation, "Science building entrance");
  assert.equal(markedFound.body.handoffLocation, "Security desk");
  assert.equal(markedFound.body.isCreator, false);
  assert.ok(new Date(markedFound.body.expiresAt) > new Date(Date.now() + 23 * 60 * 60 * 1000));

  await request(app)
    .patch(`/api/lost-found/${lostFoundId}/submission`)
    .set(finder.auth)
    .send({ handoffLocation: "Campus security office" })
    .expect(200);
  await request(app)
    .patch(`/api/lost-found/${lostFoundId}/found`)
    .set(finder.auth)
    .send({ foundLocation: "Science building entrance", handoffLocation: "Security desk" })
    .expect(409);

  const foundReport = await request(app)
    .post("/api/lost-found")
    .set(owner.auth)
    .send({
      type: "found",
      title: "Found umbrella",
      description: "Black umbrella near the main doors.",
      photo: "data:image/png;base64,aGVsbG8=",
      location: "Main doors",
      handoffLocation: "Reception"
    })
    .expect(201);
  const firstExpiry = new Date(foundReport.body.expiresAt);
  const updatedHandoff = await request(app)
    .patch(`/api/lost-found/${foundReport.body._id}/submission`)
    .set(finder.auth)
    .send({ handoffLocation: "Campus security office" })
    .expect(200);
  assert.equal(updatedHandoff.body.status, "submitted");
  assert.equal(updatedHandoff.body.handoffLocation, "Campus security office");
  assert.ok(new Date(updatedHandoff.body.expiresAt) > firstExpiry);
  await request(app).delete(`/api/lost-found/${foundReport.body._id}`).set(finder.auth).expect(403);
  await request(app).delete(`/api/lost-found/${foundReport.body._id}`).set(owner.auth).expect(204);

  const stored = FakeLostFoundItem.records.get(lostFoundId);
  stored.expiresAt = new Date(Date.now() - 1000);
  const activeItems = await request(app).get("/api/lost-found").expect(200);
  assert.deepEqual(activeItems.body, []);
  await request(app).get(`/api/lost-found/${lostFoundId}`).expect(404);
  await request(app).delete(`/api/lost-found/${lostFoundId}`).set(owner.auth).expect(404);
});

test("students can register, submit issues, and support once without supporting their own report", async () => {
  const empty = await request(app).get("/api/issues").expect(200);
  assert.deepEqual(empty.body, []);

  const alice = await registerStudent("Alice@campus.test");
  const quickReport = await request(app)
    .post("/api/issues")
    .send({ title: "AC broken", description: "The air conditioner is not cooling.", location: "Room 204" })
    .set(alice.auth)
    .expect(201);
  assert.equal(quickReport.body.description, "The air conditioner is not cooling.");
  assert.equal(quickReport.body.category, "other");
  assert.equal(quickReport.body.isCreator, true);
  assert.equal("createdBy" in quickReport.body, false);

  await request(app)
    .post("/api/issues")
    .send({ title: "AC broken", description: "The air conditioner is not cooling.", location: "Room 204" })
    .expect(401);

  await request(app)
    .post("/api/issues")
    .send({ title: "Fan not working", description: "The ceiling fan in room 204 is not working.", location: "Room 204", category: "invalid" })
    .set(alice.auth)
    .expect(400);

  const created = await request(app)
    .post("/api/issues")
    .send({
      title: "  Broken light  ",
      description: "The lights in the west hallway are not working.",
      category: "electricity",
      location: "Library, second floor",
      photo: "data:image/png;base64,aGVsbG8="
    })
    .set(alice.auth)
    .expect(201);

  assert.equal(created.body.title, "Broken light");
  assert.equal(created.body.status, "Open");
  assert.equal(created.body.votes, 0);
  assert.equal(created.body.location, "Library, second floor");
  assert.equal(created.body.photo, "data:image/png;base64,aGVsbG8=");

  await request(app)
    .post("/api/issues")
    .send({ title: "Broken light", description: "Too short", location: "Room 1", category: "electricity" })
    .set(alice.auth)
    .expect(400);
  await request(app)
    .post("/api/issues")
    .send({ title: "Broken light", description: "The lights in the hallway are broken.", location: "Room 1", photo: "data:image/svg+xml;base64,PHN2Zz4=" })
    .set(alice.auth)
    .expect(400);

  const bob = await registerStudent("bob@campus.test");
  const bobSession = await request(app)
    .post("/api/student/session")
    .send({ email: "BOB@campus.test", password: "student-password-123" })
    .expect(200);
  assert.equal(bobSession.body.email, "bob@campus.test");
  await request(app)
    .post("/api/student/session")
    .send({ email: "bob@campus.test", password: "wrong-password" })
    .expect(401);
  await request(app)
    .post("/api/student/register")
    .send({ email: "BOB@campus.test", password: "another-password" })
    .expect(409);
  await request(app).post(`/api/issues/${issueId}/vote`).set(alice.auth).expect(403);
  const voted = await request(app).post(`/api/issues/${issueId}/vote`).set(bob.auth).expect(200);
  assert.equal(voted.body.votes, 1);
  assert.equal(voted.body.hasSupported, true);
  const reloggedBobAuth = { Authorization: `Bearer ${bobSession.body.token}` };
  await request(app).post(`/api/issues/${issueId}/vote`).set(reloggedBobAuth).expect(409);
  const bobIssues = await request(app).get("/api/issues").set(bob.auth).expect(200);
  assert.equal(bobIssues.body.find((issue) => issue._id === issueId).hasSupported, true);
});

test("issue creators can edit or delete only their own open reports", async () => {
  const owner = await registerStudent("report-owner@campus.test");
  const stranger = await registerStudent("report-stranger@campus.test");
  const created = await request(app)
    .post("/api/issues")
    .send({
      title: "Broken water tap",
      description: "The tap in the east washroom is leaking continuously.",
      category: "water",
      location: "East washroom"
    })
    .set(owner.auth)
    .expect(201);
  const createdId = created.body._id;

  await request(app)
    .patch(`/api/issues/${createdId}`)
    .send({ title: "Updated water tap", description: "The east washroom tap is leaking badly.", location: "East washroom" })
    .expect(401);
  await request(app)
    .patch(`/api/issues/${createdId}`)
    .send({ title: "Updated water tap", description: "The east washroom tap is leaking badly.", location: "East washroom" })
    .set(stranger.auth)
    .expect(403);
  await request(app)
    .patch(`/api/issues/${createdId}`)
    .send({ title: "Updated water tap", description: "Short", location: "East washroom" })
    .set(owner.auth)
    .expect(400);

  const edited = await request(app)
    .patch(`/api/issues/${createdId}`)
    .send({
      title: "  Leaking washroom tap ",
      description: "The east washroom tap still leaks continuously.",
      category: "electricity",
      location: "East washroom, near sink 2",
      photo: "data:image/png;base64,aGVsbG8="
    })
    .set(owner.auth)
    .expect(200);
  assert.equal(edited.body.title, "Leaking washroom tap");
  assert.equal(edited.body.category, "water");
  assert.equal(edited.body.location, "East washroom, near sink 2");
  assert.equal(edited.body.photo, "data:image/png;base64,aGVsbG8=");
  assert.equal(edited.body.isCreator, true);

  await request(app).delete(`/api/issues/${createdId}/own`).set(stranger.auth).expect(403);
  await request(app).delete(`/api/issues/${createdId}/own`).set(owner.auth).expect(204);
  assert.deepEqual((await request(app).get("/api/issues").expect(200)).body, []);

  const reopened = await request(app)
    .post("/api/issues")
    .send({
      title: "Broken hallway light",
      description: "The light at the end of the hallway is not working.",
      category: "electricity",
      location: "North hallway"
    })
    .set(owner.auth)
    .expect(201);
  const adminLogin = await request(app).post("/api/admin/session").send({ pin: "test-admin-pin" }).expect(200);
  const adminAuth = { Authorization: `Bearer ${adminLogin.body.token}` };
  await request(app)
    .patch(`/api/issues/${reopened.body._id}/status`)
    .send({ status: "In Progress", message: "An electrician is checking the light." })
    .set(adminAuth)
    .expect(200);
  await request(app)
    .patch(`/api/issues/${reopened.body._id}`)
    .send({ title: "Updated hallway light", description: "The hallway light is still not working.", location: "North hallway" })
    .set(owner.auth)
    .expect(409);
  await request(app).delete(`/api/issues/${reopened.body._id}/own`).set(owner.auth).expect(409);

  const returnedToOpen = await request(app)
    .patch(`/api/issues/${reopened.body._id}/status`)
    .send({ status: "Open" })
    .set(adminAuth)
    .expect(200);
  assert.ok(returnedToOpen.body.inProgressAt);
  const editAfterWorkStarted = await request(app)
    .patch(`/api/issues/${reopened.body._id}`)
    .send({ title: "Updated hallway light", description: "The hallway light is still not working.", location: "North hallway" })
    .set(owner.auth);
  const deleteAfterWorkStarted = await request(app)
    .delete(`/api/issues/${reopened.body._id}/own`)
    .set(owner.auth);
  assert.equal(editAfterWorkStarted.status, 409);
  assert.equal(deleteAfterWorkStarted.status, 409);
});

test("category admins can only update issues in their assigned category", async () => {
  await FakeIssue.create({
    title: "Broken light",
    description: "The lights in the west hallway are not working.",
    location: "West hallway",
    category: "electricity"
  });
  await FakeIssue.create({
    _id: waterIssueId,
    title: "Broken tap",
    description: "The tap in the washroom is leaking continuously.",
    location: "Main building washroom",
    category: "water"
  });
  await request(app).patch(`/api/issues/${issueId}/status`).send({ status: "In Progress" }).expect(401);
  await request(app).post("/api/admin/session").send({ pin: "wrong" }).expect(401);

  const departmentLogin = await request(app)
    .post("/api/admin/session")
    .send({ pin: "ELEC-123", category: "electricity" })
    .expect(200);
  const departmentAuth = { Authorization: `Bearer ${departmentLogin.body.token}` };
  assert.equal(departmentLogin.body.category, "electricity");
  await request(app)
    .patch(`/api/issues/${issueId}/status`)
    .set(departmentAuth)
    .send({ status: "In Progress", message: "We are inspecting the light fixture." })
    .expect(200);
  await request(app)
    .patch(`/api/issues/${waterIssueId}/status`)
    .set(departmentAuth)
    .send({ status: "In Progress", message: "We are inspecting the tap." })
    .expect(403);

  const login = await request(app).post("/api/admin/session").send({ pin: "test-admin-pin" }).expect(200);
  const auth = { Authorization: `Bearer ${login.body.token}` };
  await request(app)
    .patch(`/api/issues/${issueId}/status`)
    .set(auth)
    .send({ status: "In Progress" })
    .expect(400);
  const started = await request(app)
    .patch(`/api/issues/${issueId}/status`)
    .set(auth)
    .send({ status: "In Progress", message: "An electrician is assigned to this repair." })
    .expect(200);
  assert.ok(started.body.inProgressAt);
  assert.equal(started.body.statusUpdates[started.body.statusUpdates.length - 1].message, "An electrician is assigned to this repair.");

  const firstStartedAt = started.body.inProgressAt;
  const resolved = await request(app)
    .patch(`/api/issues/${issueId}/status`)
    .set(auth)
    .send({ status: "Resolved", message: "The light has been replaced and tested." })
    .expect(200);
  assert.equal(resolved.body.statusUpdates[resolved.body.statusUpdates.length - 1].updatedByCategory, "electricity");
  const reopened = await request(app)
    .patch(`/api/issues/${issueId}/status`)
    .set(auth)
    .send({ status: "In Progress", message: "We are rechecking the replacement." })
    .expect(200);

  assert.equal(reopened.body.inProgressAt, firstStartedAt);
  assert.ok(reopened.body.resolvedAt);
  const publicIssues = await request(app).get("/api/issues").expect(200);
  assert.ok(publicIssues.body.find((issue) => issue._id === issueId).statusUpdates.some((update) => update.message === "The light has been replaced and tested."));
  await request(app)
    .patch(`/api/issues/${issueId}/status`)
    .set(auth)
    .send({ status: "Unknown" })
    .expect(400);
  await request(app)
    .patch(`/api/issues/${issueId}/status`)
    .set(auth)
    .send({ status: "Resolved" })
    .expect(400);
});

test("admin can delete reports and invalid issue IDs are rejected", async () => {
  const student = await registerStudent("voter@campus.test");
  await request(app).post("/api/issues/not-an-id/vote").set(student.auth).expect(400);
  await FakeIssue.create({
    title: "Broken light",
    description: "The lights in the west hallway are not working.",
    location: "West hallway",
    category: "electricity",
    photo: "data:image/png;base64,aGVsbG8="
  });
  const { body } = await request(app).post("/api/admin/session").send({ pin: "test-admin-pin" }).expect(200);
  const auth = { Authorization: `Bearer ${body.token}` };

  await request(app).delete(`/api/issues/${issueId}`).expect(401);
  await request(app).delete(`/api/issues/${issueId}`).set(auth).send({ reason: "  " }).expect(400);
  await request(app).delete(`/api/issues/${issueId}`).set(auth).send({ reason: "Duplicate report." }).expect(200);
  const list = await request(app).get("/api/issues").expect(200);
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].deletedAt != null, true);
  assert.equal(list.body[0].deletionReason, "Duplicate report.");
  assert.equal(list.body[0].description, "");
  assert.equal(list.body[0].photo, "");
  await request(app).post(`/api/issues/${issueId}/vote`).set(student.auth).expect(410);
});

test("staff can transfer issues with a note and rejected inputs do not change the issue", async () => {
  await FakeIssue.create({
    title: "Broken light",
    description: "The lights in the west hallway are not working.",
    location: "West hallway",
    category: "infrastructure"
  });
  const login = await request(app)
    .post("/api/admin/session")
    .send({ pin: "ELEC-123", category: "electricity" })
    .expect(200);
  const auth = { Authorization: `Bearer ${login.body.token}` };
  await request(app)
    .patch(`/api/issues/${issueId}/transfer`)
    .set(auth)
    .send({ category: "water", message: "Move this to water." })
    .expect(403);

  const { body } = await request(app).post("/api/admin/session").send({ pin: "test-admin-pin" }).expect(200);
  const transferred = await request(app)
    .patch(`/api/issues/${issueId}/transfer`)
    .set({ Authorization: `Bearer ${body.token}` })
    .send({ category: "electricity", message: "Electrical lighting repair is needed." })
    .expect(200);
  assert.equal(transferred.body.category, "electricity");
  assert.equal(transferred.body.transferHistory[0].from, "infrastructure");
  assert.equal(transferred.body.transferHistory[0].to, "electricity");
  assert.equal(transferred.body.transferHistory[0].message, "Electrical lighting repair is needed.");
});
