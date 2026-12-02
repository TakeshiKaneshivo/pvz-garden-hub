import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppInstance } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { generateInitialSaveBundle } from '../src/pvz-binary.js';
import { resolveSnapshotPath } from '../src/storage.js';

function encodeFiles(files: Record<string, Buffer>): Record<string, string> {
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.toString('base64')]));
}

function decodeFiles(files: Record<string, string>): Record<string, Buffer> {
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v, 'base64')]));
}

async function registerAgent(
  app: AppInstance['app'],
  username: string,
  displayName = username,
  password = 'password123',
) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({
    username,
    displayName,
    password,
    confirmPassword: password,
  });
  expect(res.status).toBe(201);
  return { agent, user: res.body.user };
}

describe('pvz-garden-hub backend API', () => {
  let tmpRoot: string;
  let dataDir: string;
  let staticDir: string;
  let assetsDir: string;
  let instance: AppInstance;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pvz-hub-test-'));
    dataDir = path.join(tmpRoot, 'data');
    staticDir = path.join(tmpRoot, 'web-dist');
    assetsDir = path.join(tmpRoot, 'dist-assets');

    fs.mkdirSync(staticDir, { recursive: true });
    fs.mkdirSync(path.join(assetsDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(staticDir, 'index.html'), '<html>lobby</html>');
    fs.writeFileSync(path.join(staticDir, 'play.html'), '<html>player</html>');
    fs.writeFileSync(path.join(assetsDir, 'assets-manifest.json'), JSON.stringify({ bundleFormat: 'pvz-bundle-v1-le' }));
    fs.writeFileSync(path.join(assetsDir, 'assets', 'lawn-part-000.bin'), Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0xaa, 0xbb]));
    fs.writeFileSync(path.join(assetsDir, 'assets', 'engine.wasm'), Buffer.from([0x00, 0x61, 0x73, 0x6d]));

    instance = createApp({ dataDir, staticDir, assetsDir });
  });

  afterEach(() => {
    instance.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('serves health, static html, and assets with proper headers and no gzip on .bin', async () => {
    const health = await request(instance.app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ ok: true });
    expect(health.headers['cache-control']).toBe('no-store, private');
    expect(health.headers['x-content-options'] ?? health.headers['x-content-type-options']).toBe('nosniff');

    const binRes = await request(instance.app)
      .get('/assets/lawn-part-000.bin')
      .set('Accept-Encoding', 'gzip, deflate, br')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(binRes.status).toBe(200);
    expect(binRes.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(binRes.headers['content-encoding']).toBeUndefined();
    expect(Buffer.isBuffer(binRes.body)).toBe(true);
    expect(binRes.body).toEqual(Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0xaa, 0xbb]));

    const wasmRes = await request(instance.app).get('/assets/engine.wasm');
    expect(wasmRes.status).toBe(200);
    expect(wasmRes.headers['content-type']).toContain('application/wasm');
    expect(wasmRes.headers['cache-control']).toBe('public, max-age=31536000, immutable');

    const htmlRes = await request(instance.app).get('/play.html');
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers['cache-control']).toBe('no-cache');

    const manifestRes = await request(instance.app).get('/assets-manifest.json');
    expect(manifestRes.status).toBe(200);
    expect(manifestRes.headers['cache-control']).toBe('no-cache');
  });

  it('handles register, login, me, logout, and auth guards', async () => {
    const anonMe = await request(instance.app).get('/api/auth/me');
    expect(anonMe.status).toBe(200);
    expect(anonMe.body).toEqual({ user: null });

    const unauthSaves = await request(instance.app).get('/api/saves');
    expect(unauthSaves.status).toBe(401);

    const agent = request.agent(instance.app);
    const badReg = await agent.post('/api/auth/register').send({
      username: 'ab',
      displayName: 'Test',
      password: 'password123',
      confirmPassword: 'password123',
    });
    expect(badReg.status).toBe(400);

    const reg = await agent.post('/api/auth/register').send({
      username: 'Dave_01',
      displayName: 'Crazy Dave',
      password: 'password123',
      confirmPassword: 'password123',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.username).toBe('Dave_01');
    const setCookie = reg.headers['set-cookie']?.[0] || '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    // Duplicate username (case-insensitive)
    const dup = await request(instance.app).post('/api/auth/register').send({
      username: 'dave_01',
      displayName: 'Another',
      password: 'password123',
      confirmPassword: 'password123',
    });
    expect(dup.status).toBe(409);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe('Dave_01');

    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).toBe(204);

    const afterLogout = await agent.get('/api/auth/me');
    expect(afterLogout.body).toEqual({ user: null });

    const badLogin = await agent.post('/api/auth/login').send({
      username: 'dave_01',
      password: 'wrongpassword',
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await agent.post('/api/auth/login').send({
      username: 'dave_01',
      password: 'password123',
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.user.displayName).toBe('Crazy Dave');
  });

  it('preserves save sort order on GET/rename/unchanged PUT and updates on gameplay PUT', async () => {
    const { agent } = await registerAgent(instance.app, 'player1');

    const s1Res = await agent.post('/api/saves').send({ name: 'First Save', originType: 'from_zero' });
    expect(s1Res.status).toBe(201);
    const s1 = s1Res.body.save;

    await new Promise((r) => setTimeout(r, 15));
    const s2Res = await agent.post('/api/saves').send({ name: 'Second Save', originType: 'full_unlock' });
    expect(s2Res.status).toBe(201);
    const s2 = s2Res.body.save;

    // Initial order: s2 then s1
    const list1 = await agent.get('/api/saves');
    expect(list1.body.saves.map((s: { id: string }) => s.id)).toEqual([s2.id, s1.id]);

    // GET bundle on s1 updates lastOpenedAt only, NEVER savedAt or sort order
    await new Promise((r) => setTimeout(r, 15));
    const bundle1 = await agent.get(`/api/saves/${s1.id}/bundle`);
    expect(bundle1.status).toBe(200);
    expect(bundle1.body.save.savedAt).toBe(s1.savedAt);
    expect(bundle1.body.save.lastOpenedAt).not.toBeNull();

    const list2 = await agent.get('/api/saves');
    expect(list2.body.saves.map((s: { id: string }) => s.id)).toEqual([s2.id, s1.id]);

    // Rename s1 does not change savedAt or sort order
    const ren = await agent.patch(`/api/saves/${s1.id}`).send({ name: 'First Renamed' });
    expect(ren.status).toBe(200);
    expect(ren.body.save.savedAt).toBe(s1.savedAt);

    // PUT bundle with only playtime bytes mutated -> unchanged: true, revision stays 1
    const decoded = decodeFiles(bundle1.body.files);
    decoded['user1.dat'].writeUInt32LE(9999, 0x02e0);
    decoded['user1.dat'].writeUInt32LE(8888, 0x02e4);
    const unchangedPut = await agent.put(`/api/saves/${s1.id}/bundle`).send({
      expectedRevision: s1.revision,
      files: encodeFiles(decoded),
    });
    expect(unchangedPut.status).toBe(200);
    expect(unchangedPut.body.unchanged).toBe(true);
    expect(unchangedPut.body.save.revision).toBe(1);
    expect(unchangedPut.body.save.savedAt).toBe(s1.savedAt);

    const list3 = await agent.get('/api/saves');
    expect(list3.body.saves.map((s: { id: string }) => s.id)).toEqual([s2.id, s1.id]);

    // Reject disallowed files like registry.regemu
    const badPut = await agent.put(`/api/saves/${s1.id}/bundle`).send({
      expectedRevision: s1.revision,
      files: encodeFiles({ ...decoded, 'registry.regemu': Buffer.from('bad') }),
    });
    expect(badPut.status).toBe(400);

    // Real gameplay change (Pool Endless = 14 flags) -> bumps revision, savedAt, moves s1 to top, returns newRecords
    await new Promise((r) => setTimeout(r, 15));
    decoded['user1.dat'].writeUInt32LE(14, 0x0040);
    const realPut = await agent.put(`/api/saves/${s1.id}/bundle`).send({
      expectedRevision: 1,
      lastActiveMode: 'survival_pool',
      files: encodeFiles(decoded),
    });
    expect(realPut.status).toBe(200);
    expect(realPut.body.unchanged).toBe(false);
    expect(realPut.body.save.revision).toBe(2);
    expect(realPut.body.save.records.survival_pool).toBe(14);
    expect(realPut.body.newRecords).toEqual([
      { modeKey: 'survival_pool', score: 14, unit: 'flags', previousBestSubmitted: 0 },
    ]);

    const list4 = await agent.get('/api/saves');
    expect(list4.body.saves.map((s: { id: string }) => s.id)).toEqual([s1.id, s2.id]);
  });

  it('handles 409 conflict, conflict-copy, forceOverwrite, 10-backup retention, and restore', async () => {
    const { agent } = await registerAgent(instance.app, 'backupuser');
    const created = await agent.post('/api/saves').send({ name: 'Main Run', originType: 'full_unlock' });
    const saveId = created.body.save.id as string;

    const initialBundle = await agent.get(`/api/saves/${saveId}/bundle`);
    const files = decodeFiles(initialBundle.body.files);

    // Perform 12 distinct updates -> revisions 2..13
    for (let i = 1; i <= 12; i++) {
      const copy = { 'users.dat': Buffer.from(files['users.dat']), 'user1.dat': Buffer.from(files['user1.dat']) };
      copy['user1.dat'].writeUInt32LE(i * 2, 0x0040); // Pool flags = 2, 4, ..., 24
      const res = await agent.put(`/api/saves/${saveId}/bundle`).send({
        expectedRevision: i,
        files: encodeFiles(copy),
      });
      expect(res.status).toBe(200);
      expect(res.body.save.revision).toBe(i + 1);
    }

    // Backup cap is 10: revisions 13..4 retained
    const backupsRes = await agent.get(`/api/saves/${saveId}/backups`);
    expect(backupsRes.status).toBe(200);
    expect(backupsRes.body.backups).toHaveLength(10);
    expect(backupsRes.body.backups.map((b: { revision: number }) => b.revision)).toEqual([
      13, 12, 11, 10, 9, 8, 7, 6, 5, 4,
    ]);

    // Stale expectedRevision returns 409 Conflict
    const conflictFiles = {
      'users.dat': Buffer.from(files['users.dat']),
      'user1.dat': Buffer.from(files['user1.dat']),
    };
    conflictFiles['user1.dat'].writeUInt32LE(99, 0x0038); // Day flags = 99
    const conflictRes = await agent.put(`/api/saves/${saveId}/bundle`).send({
      expectedRevision: 5,
      files: encodeFiles(conflictFiles),
    });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.conflict).toBe(true);
    expect(conflictRes.body.cloudSave.revision).toBe(13);

    // Create conflict copy preserving originType = 'full_unlock'
    const copyRes = await agent.post(`/api/saves/${saveId}/conflict-copy`).send({
      lastActiveMode: 'survival_day',
      files: encodeFiles(conflictFiles),
    });
    expect(copyRes.status).toBe(201);
    expect(copyRes.body.save.originType).toBe('full_unlock');
    expect(copyRes.body.save.name).toMatch(/^Main Run \(冲突副本 \d{4}-\d{2}-\d{2} \d{2}:\d{2}\)$/);
    expect(copyRes.body.save.records.survival_day).toBe(99);

    // Restore revision 4 (Pool flags = 6) -> creates revision 14 while keeping revision 13 in backups
    const rev4Backup = backupsRes.body.backups.find((b: { revision: number }) => b.revision === 4);
    const restoreRes = await agent.post(`/api/saves/${saveId}/backups/${rev4Backup.id}/restore`);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.save.revision).toBe(14);
    expect(restoreRes.body.save.records.survival_pool).toBe(6);

    const backupsAfterRestore = await agent.get(`/api/saves/${saveId}/backups`);
    expect(backupsAfterRestore.body.backups).toHaveLength(10);
    expect(backupsAfterRestore.body.backups[0].revision).toBe(14);
    expect(backupsAfterRestore.body.backups[1].revision).toBe(13);

    // forceOverwrite works even with stale expectedRevision
    const overwriteRes = await agent.put(`/api/saves/${saveId}/bundle`).send({
      expectedRevision: 1,
      forceOverwrite: true,
      files: encodeFiles(conflictFiles),
    });
    expect(overwriteRes.status).toBe(200);
    expect(overwriteRes.body.save.revision).toBe(15);
  });

  it('runs unified leaderboard, tie-breaking, duplicate suppression, and save-delete preservation', async () => {
    const { agent: aliceAgent } = await registerAgent(instance.app, 'alice', 'Alice');
    const { agent: bobAgent } = await registerAgent(instance.app, 'bob', 'Bob');

    const aliceSaveA = (await aliceAgent.post('/api/saves').send({ name: 'Alice Zero', originType: 'from_zero' })).body
      .save;
    const aliceSaveB = (await aliceAgent.post('/api/saves').send({ name: 'Alice Full', originType: 'full_unlock' }))
      .body.save;
    const bobSave = (await bobAgent.post('/api/saves').send({ name: 'Bob Full', originType: 'full_unlock' })).body.save;

    const makeFilesWithPool = (flags: number) => {
      const b = generateInitialSaveBundle('from_zero');
      b['user1.dat'].writeUInt32LE(flags, 0x0040);
      return encodeFiles(b);
    };

    // Alice reaches 20 flags on save A, Bob reaches 20 flags -> Alice wins tie-break (submitted earlier)
    await aliceAgent.put(`/api/saves/${aliceSaveA.id}/bundle`).send({
      expectedRevision: 1,
      files: makeFilesWithPool(20),
    });
    await bobAgent.put(`/api/saves/${bobSave.id}/bundle`).send({
      expectedRevision: 1,
      files: makeFilesWithPool(20),
    });

    const subAlice1 = await aliceAgent
      .post('/api/leaderboard/submit')
      .send({ saveId: aliceSaveA.id, modeKey: 'survival_pool' });
    expect(subAlice1.status).toBe(200);
    expect(subAlice1.body.duplicate).toBe(false);
    expect(subAlice1.body.rank).toBe(1);

    // Duplicate suppression
    const subAliceDup = await aliceAgent
      .post('/api/leaderboard/submit')
      .send({ saveId: aliceSaveA.id, modeKey: 'survival_pool' });
    expect(subAliceDup.status).toBe(200);
    expect(subAliceDup.body.duplicate).toBe(true);

    await new Promise((r) => setTimeout(r, 15));
    const subBob = await bobAgent
      .post('/api/leaderboard/submit')
      .send({ saveId: bobSave.id, modeKey: 'survival_pool' });
    expect(subBob.status).toBe(200);
    expect(subBob.body.rank).toBe(2);

    const publicBoard1 = await request(instance.app).get('/api/leaderboard?mode=survival_pool');
    expect(publicBoard1.status).toBe(200);
    expect(publicBoard1.body.unit).toBe('flags');
    expect(publicBoard1.body.entries.map((e: { username: string; originType: string; score: number }) => [e.username, e.originType, e.score])).toEqual([
      ['alice', 'from_zero', 20],
      ['bob', 'full_unlock', 20],
    ]);

    // Alice reaches 35 flags on save B -> only 1 best row per user on public leaderboard, history has both
    await aliceAgent.put(`/api/saves/${aliceSaveB.id}/bundle`).send({
      expectedRevision: 1,
      files: makeFilesWithPool(35),
    });
    const subAlice2 = await aliceAgent
      .post('/api/leaderboard/submit')
      .send({ saveId: aliceSaveB.id, modeKey: 'survival_pool' });
    expect(subAlice2.body.duplicate).toBe(false);
    expect(subAlice2.body.rank).toBe(1);

    const aliceMe = await aliceAgent.get('/api/leaderboard/me');
    expect(aliceMe.status).toBe(200);
    expect(aliceMe.body.history).toHaveLength(2);

    // Deleting Alice's save B preserves leaderboard entry with saveId = null and snapshot name
    const delRes = await aliceAgent.delete(`/api/saves/${aliceSaveB.id}`);
    expect(delRes.status).toBe(200);

    const publicBoard2 = await request(instance.app).get('/api/leaderboard?mode=survival_pool');
    expect(publicBoard2.body.entries).toHaveLength(2);
    expect(publicBoard2.body.entries[0]).toMatchObject({
      rank: 1,
      username: 'alice',
      saveId: null,
      saveName: 'Alice Full',
      originType: 'full_unlock',
      score: 35,
    });
  });

  it('cleans up orphan .tmp files on startup and enforces max saves per user', async () => {
    const orphanPath = path.join(dataDir, 'saves', 'user-x', 'save-y', 'rev-1.bundle.gz.1234.tmp');
    fs.mkdirSync(path.dirname(orphanPath), { recursive: true });
    fs.writeFileSync(orphanPath, 'orphan');

    instance.close();
    instance = createApp({ dataDir, staticDir, assetsDir });
    expect(fs.existsSync(orphanPath)).toBe(false);

    const { agent } = await registerAgent(instance.app, 'capuser');
    for (let i = 1; i <= 20; i++) {
      const res = await agent.post('/api/saves').send({ name: `Save ${i}`, originType: 'from_zero' });
      expect(res.status).toBe(201);
    }
    const overCap = await agent.post('/api/saves').send({ name: 'Save 21', originType: 'from_zero' });
    expect(overCap.status).toBe(400);
  });

  it('enforces strict cross-user ownership isolation across save and leaderboard routes', async () => {
    const { agent: alice } = await registerAgent(instance.app, 'ownerA');
    const { agent: bob } = await registerAgent(instance.app, 'otherB');

    const saveRes = await alice.post('/api/saves').send({ name: 'Private Save', originType: 'from_zero' });
    const saveId = saveRes.body.save.id as string;

    expect((await bob.patch(`/api/saves/${saveId}`).send({ name: 'Hacked' })).status).toBe(404);
    expect((await bob.delete(`/api/saves/${saveId}`)).status).toBe(404);
    expect((await bob.get(`/api/saves/${saveId}/bundle`)).status).toBe(404);
    expect((await bob.get(`/api/saves/${saveId}/backups`)).status).toBe(404);
    expect(
      (
        await bob.put(`/api/saves/${saveId}/bundle`).send({
          expectedRevision: 1,
          files: encodeFiles(generateInitialSaveBundle('from_zero')),
        })
      ).status,
    ).toBe(404);
    expect((await bob.post('/api/leaderboard/submit').send({ saveId, modeKey: 'survival_pool' })).status).toBe(404);
  });

  it('reads DEFAULT_LANG dynamically (trimmed, case-insensitive) on /api/config and validates PORT fallback', async () => {
    const prevLang = process.env.DEFAULT_LANG;
    const prevPort = process.env.PORT;
    try {
      delete process.env.DEFAULT_LANG;
      const defaultApp = createApp({ dataDir: path.join(tmpRoot, 'cfg-default'), staticDir, assetsDir });
      try {
        const res = await request(defaultApp.app).get('/api/config');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ defaultLang: 'zh' });
      } finally {
        defaultApp.close();
      }

      process.env.DEFAULT_LANG = '  En  ';
      const enApp = createApp({ dataDir: path.join(tmpRoot, 'cfg-en'), staticDir, assetsDir });
      try {
        const res = await request(enApp.app).get('/api/config');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ defaultLang: 'en' });
      } finally {
        enApp.close();
      }

      process.env.DEFAULT_LANG = 'fr';
      expect(loadConfig().defaultLang).toBe('zh');

      process.env.PORT = 'not-a-number';
      expect(loadConfig().port).toBe(3000);
      process.env.PORT = '-5';
      expect(loadConfig().port).toBe(3000);
      process.env.PORT = '8081';
      expect(loadConfig().port).toBe(8081);
    } finally {
      if (prevLang === undefined) delete process.env.DEFAULT_LANG;
      else process.env.DEFAULT_LANG = prevLang;
      if (prevPort === undefined) delete process.env.PORT;
      else process.env.PORT = prevPort;
    }
  });

  it('rejects oversized JSON (>256kb) on non-bundle routes while allowing large payloads on bundle routes', async () => {
    const { agent } = await registerAgent(instance.app, 'sizetester');
    const created = await agent.post('/api/saves').send({ name: 'Big Save', originType: 'from_zero' });
    expect(created.status).toBe(201);
    const saveId = created.body.save.id as string;

    // Non-bundle routes must reject >256kb JSON with 413
    const bigString = 'x'.repeat(300 * 1024);
    const oversizedLogin = await request(instance.app)
      .post('/api/auth/login')
      .send({ username: 'sizetester', password: bigString });
    expect(oversizedLogin.status).toBe(413);

    const oversizedCreate = await agent.post('/api/saves').send({ name: bigString, originType: 'from_zero' });
    expect(oversizedCreate.status).toBe(413);

    // Bundle upload (>512kb JSON, well above 256kb global limit) must succeed on PUT /bundle and POST /conflict-copy
    const base = generateInitialSaveBundle('full_unlock');
    const largeV4 = Buffer.alloc(400 * 1024, 0x41); // ~533 KB base64 (> 256kb JSON)
    const largeFiles = encodeFiles({
      ...base,
      'game1_13.v4': largeV4,
    });

    const putRes = await agent.put(`/api/saves/${saveId}/bundle`).send({
      expectedRevision: 1,
      lastActiveMode: 'survival_pool',
      files: largeFiles,
    });
    expect(putRes.status).toBe(200);
    expect(putRes.body.unchanged).toBe(false);
    expect(putRes.body.save.revision).toBe(2);

    const conflictCopyRes = await agent.post(`/api/saves/${saveId}/conflict-copy`).send({
      lastActiveMode: 'survival_pool',
      files: largeFiles,
    });
    expect(conflictCopyRes.status).toBe(201);
  });

  it('rejects >128 char passwords on register and login and enforces auth rate limiting (429)', async () => {
    const longPassword = 'a'.repeat(129);

    const regTooLong = await request(instance.app).post('/api/auth/register').send({
      username: 'longpwuser',
      displayName: 'Long PW',
      password: longPassword,
      confirmPassword: longPassword,
    });
    expect(regTooLong.status).toBe(400);
    expect(regTooLong.body).toEqual({ error: 'Password must be at most 128 characters' });

    const loginTooLong = await request(instance.app).post('/api/auth/login').send({
      username: 'longpwuser',
      password: longPassword,
    });
    expect(loginTooLong.status).toBe(400);
    expect(loginTooLong.body).toEqual({ error: 'Password must be at most 128 characters' });

    // Non-existent user login returns 401 cleanly (after dummy scrypt check)
    const missingUser = await request(instance.app).post('/api/auth/login').send({
      username: 'nobody_here',
      password: 'password123',
    });
    expect(missingUser.status).toBe(401);
    expect(missingUser.body).toEqual({ error: 'Invalid username or password' });

    // Rate limiting when configured low
    const limitedApp = createApp({
      dataDir: path.join(tmpRoot, 'rate-limit-data'),
      staticDir,
      assetsDir,
      authRateLimitMax: 3,
      authRateLimitWindowMs: 60_000,
    });
    try {
      for (let i = 0; i < 3; i++) {
        const res = await request(limitedApp.app).post('/api/auth/login').send({
          username: 'nobody',
          password: 'password123',
        });
        expect(res.status).toBe(401);
      }
      const throttledLogin = await request(limitedApp.app).post('/api/auth/login').send({
        username: 'nobody',
        password: 'password123',
      });
      expect(throttledLogin.status).toBe(429);
      expect(throttledLogin.body).toEqual({ error: 'Too many requests, please try again later' });

      const throttledRegister = await request(limitedApp.app).post('/api/auth/register').send({
        username: 'blockeduser',
        displayName: 'Blocked',
        password: 'password123',
        confirmPassword: 'password123',
      });
      expect(throttledRegister.status).toBe(429);
      expect(throttledRegister.body).toEqual({ error: 'Too many requests, please try again later' });
    } finally {
      limitedApp.close();
    }
  });

  it('stores relative POSIX paths in save_backups.file_path that remain readable after DATA_DIR relocation', async () => {
    const { agent, user } = await registerAgent(instance.app, 'relpathuser');
    const created = await agent.post('/api/saves').send({ name: 'Portable Save', originType: 'full_unlock' });
    expect(created.status).toBe(201);
    const saveId = created.body.save.id as string;

    const row = instance.db
      .prepare('SELECT file_path FROM save_backups WHERE save_id = ?')
      .get(saveId) as { file_path: string };
    expect(path.isAbsolute(row.file_path)).toBe(false);
    expect(row.file_path).toBe(`${user.id}/${saveId}/rev-00001.bundle.gz`);

    // Legacy absolute path inside savesRoot remains valid; path traversal is rejected
    const legacyAbs = path.join(dataDir, 'saves', user.id, saveId, 'rev-1.bundle.gz');
    expect(resolveSnapshotPath(dataDir, legacyAbs)).toBe(path.resolve(legacyAbs));
    expect(() => resolveSnapshotPath(dataDir, '../hub.sqlite')).toThrow(/escapes saves root/i);
    expect(() => resolveSnapshotPath(dataDir, '/etc/passwd')).toThrow(/escapes saves root/i);

    // Relocate entire DATA_DIR to a new path and verify existing save bundle is still readable
    instance.close();
    const relocatedDir = path.join(tmpRoot, 'relocated-data');
    fs.cpSync(dataDir, relocatedDir, { recursive: true });
    instance = createApp({ dataDir: relocatedDir, staticDir, assetsDir });

    const relocatedAgent = request.agent(instance.app);
    const loginRes = await relocatedAgent.post('/api/auth/login').send({
      username: 'relpathuser',
      password: 'password123',
    });
    expect(loginRes.status).toBe(200);

    const bundleRes = await relocatedAgent.get(`/api/saves/${saveId}/bundle`);
    expect(bundleRes.status).toBe(200);
    expect(Object.keys(bundleRes.body.files).sort()).toEqual(['user1.dat', 'users.dat']);
  });

  it('validates lastActiveMode and truncates conflict copy names to <= 48 chars', async () => {
    const { agent } = await registerAgent(instance.app, 'modeuser');
    const maxName = 'A'.repeat(48);
    const created = await agent.post('/api/saves').send({ name: maxName, originType: 'from_zero' });
    expect(created.status).toBe(201);
    const saveId = created.body.save.id as string;

    const modified = generateInitialSaveBundle('from_zero');
    modified['user1.dat'].writeUInt32LE(5, 0x0040);

    for (const invalidMode of ['', 'a'.repeat(33), 'bad mode!', '../evil', 123, { a: 1 }]) {
      const badPut = await agent.put(`/api/saves/${saveId}/bundle`).send({
        expectedRevision: 1,
        lastActiveMode: invalidMode,
        files: encodeFiles(modified),
      });
      expect(badPut.status).toBe(400);
      expect(badPut.body).toEqual({ error: 'Invalid active mode' });

      const badCopy = await agent.post(`/api/saves/${saveId}/conflict-copy`).send({
        lastActiveMode: invalidMode,
        files: encodeFiles(modified),
      });
      expect(badCopy.status).toBe(400);
      expect(badCopy.body).toEqual({ error: 'Invalid active mode' });
    }

    // null lastActiveMode is accepted
    const nullModePut = await agent.put(`/api/saves/${saveId}/bundle`).send({
      expectedRevision: 1,
      lastActiveMode: null,
      files: encodeFiles(modified),
    });
    expect(nullModePut.status).toBe(200);

    // Conflict copy of 48-char save name stays <= 48 chars
    const copyRes = await agent.post(`/api/saves/${saveId}/conflict-copy`).send({
      lastActiveMode: 'survival_pool',
      files: encodeFiles(modified),
    });
    expect(copyRes.status).toBe(201);
    expect((copyRes.body.save.name as string).length).toBeLessThanOrEqual(48);
  });

  it('prunes expired sessions on login/register', async () => {
    const { user } = await registerAgent(instance.app, 'sessionuser');
    const expiredAt = new Date(Date.now() - 60_000).toISOString();
    instance.db
      .prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .run('expired-token-hash', user.id, expiredAt, expiredAt);

    const beforeCount = (
      instance.db.prepare("SELECT COUNT(*) as cnt FROM sessions WHERE token_hash = 'expired-token-hash'").get() as {
        cnt: number;
      }
    ).cnt;
    expect(beforeCount).toBe(1);

    const loginRes = await request(instance.app).post('/api/auth/login').send({
      username: 'sessionuser',
      password: 'password123',
    });
    expect(loginRes.status).toBe(200);

    const afterCount = (
      instance.db.prepare("SELECT COUNT(*) as cnt FROM sessions WHERE token_hash = 'expired-token-hash'").get() as {
        cnt: number;
      }
    ).cnt;
    expect(afterCount).toBe(0);
  });
});
