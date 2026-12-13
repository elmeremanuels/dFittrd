// @vitest-environment jsdom
/**
 * D66: where the avatar store keeps things once "Remember me" was switched in this page. A picture can be underway
 * for half a minute, and the card that asked for it passes on the setting as it stood at the tap.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetAllAvatars, forgetAvatar, keepAvatarsInMemoryOnly, keepAvatarsInStorage, loadAvatar, loadTone, loadWear, resetAvatarStoreForTests, saveAvatar, saveTone, saveWear, type KeptAvatar } from '../avatarStore';

const SHOP = '00000000-0000-4000-8000-0000000000e1';
const AVATAR = { id: 'avatar-1', image: 'data:image/png;base64,AVATAR', ref: { waist: 1, hip: 1 }, family: 'female', bust: 'average' } as unknown as KeptAvatar;
const keptKeys = (): string[] => Object.keys(localStorage).filter((k) => k.startsWith('curtain.avatar')).sort();
const AV = `curtain.avatar.v1.${SHOP}`;
const TONE = `curtain.avatar.tone.v1.${SHOP}`;
const WEAR = `curtain.avatarwear.v1.${SHOP}`;

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  resetAvatarStoreForTests();
});

describe('D66: the avatar store follows "Remember me" as it was last switched in this page', () => {
  it('not switched here: the caller says where a thing is kept', () => {
    saveAvatar(SHOP, AVATAR, true);
    expect(keptKeys()).toEqual([AV]);
    saveWear(SHOP, AVATAR.id, 'p1', 'data:image/jpeg;base64,ONE', false);
    expect(keptKeys()).toEqual([AV]);
    expect(loadWear(SHOP, AVATAR.id, 'p1', false)).toBe('data:image/jpeg;base64,ONE');
  });

  it('switched off: a save that still says "remember" stays in this page; storage is not read either', () => {
    saveAvatar(SHOP, AVATAR, true);
    keepAvatarsInMemoryOnly();
    expect(keptKeys()).toEqual([]);
    saveWear(SHOP, AVATAR.id, 'p1', 'data:image/jpeg;base64,ONE', true);
    saveTone(SHOP, 'warm', true);
    saveAvatar(SHOP, { ...AVATAR, id: 'avatar-2' }, true);
    expect(keptKeys()).toEqual([]);
    expect(loadAvatar(SHOP, false)?.id).toBe('avatar-2');
    expect(loadTone(SHOP, false)).toBe('warm');
    // what another page of the embed stores after that is not taken from storage by this one
    localStorage.setItem(`curtain.avatar.tone.v1.other`, 'olive');
    expect(loadTone('other', true)).toBeNull();
  });

  it('switched on: a save that still says "do not remember" is stored, and storage is read', () => {
    keepAvatarsInMemoryOnly();
    saveAvatar(SHOP, AVATAR, false);
    saveTone(SHOP, 'rosy', false);
    expect(keptKeys()).toEqual([]);
    keepAvatarsInStorage();
    expect(keptKeys()).toEqual([TONE, AV]);
    saveWear(SHOP, AVATAR.id, 'p1', 'data:image/jpeg;base64,ONE', false);
    expect(keptKeys()).toEqual([TONE, AV, WEAR]);
    // a later visit (a new page) finds all of it
    resetAvatarStoreForTests();
    expect(loadAvatar(SHOP, true)?.id).toBe('avatar-1');
    expect(loadWear(SHOP, AVATAR.id, 'p1', true)).toBe('data:image/jpeg;base64,ONE');
    expect(loadTone(SHOP, true)).toBe('rosy');
    // and what another page of the embed stored is read, whatever the caller still says
    keepAvatarsInStorage();
    localStorage.setItem(`curtain.avatar.tone.v1.other`, 'olive');
    expect(loadTone('other', false)).toBe('olive');
  });
});

describe('D67: the switch, a delete and "Forget me" together', () => {
  it('switched off: "Delete my avatar" and "New avatar" take things out of this page too', () => {
    saveAvatar(SHOP, AVATAR, true);
    saveWear(SHOP, AVATAR.id, 'p1', 'data:image/jpeg;base64,ONE', true);
    saveTone(SHOP, 'warm', true);
    keepAvatarsInMemoryOnly();
    // a new avatar: the pictures of the old one go, in this page as well
    saveAvatar(SHOP, { ...AVATAR, id: 'avatar-2' }, true);
    expect(loadWear(SHOP, AVATAR.id, 'p1', false)).toBeNull();
    forgetAvatar(SHOP);
    for (const persist of [true, false]) {
      expect(loadAvatar(SHOP, persist)).toBeNull();
      expect(loadTone(SHOP, persist)).toBeNull();
    }
    // on again: the deleted avatar does not come back
    keepAvatarsInStorage();
    expect(keptKeys()).toEqual([]);
  });

  it('switched on again: what this window holds is what is stored, also over an older stored value', () => {
    saveAvatar(SHOP, AVATAR, true);
    keepAvatarsInMemoryOnly();
    saveAvatar(SHOP, { ...AVATAR, id: 'avatar-2' }, false);
    // another page of the embed stored the older avatar again meanwhile
    localStorage.setItem(AV, JSON.stringify(AVATAR));
    keepAvatarsInStorage();
    expect((JSON.parse(localStorage.getItem(AV)!) as KeptAvatar).id).toBe('avatar-2');
  });

  it('"Forget me" leaves the switch as it stands: off stays off, on stays on', () => {
    keepAvatarsInMemoryOnly();
    saveAvatar(SHOP, AVATAR, true);
    forgetAllAvatars();
    expect(loadAvatar(SHOP, true)).toBeNull();
    // a card after the forget that still says "remember"
    saveAvatar(SHOP, { ...AVATAR, id: 'avatar-2' }, true);
    expect(keptKeys()).toEqual([]);
    keepAvatarsInStorage();
    forgetAllAvatars();
    expect(keptKeys()).toEqual([]);
    // a card after the forget that still says "do not remember"
    saveAvatar(SHOP, { ...AVATAR, id: 'avatar-3' }, false);
    expect(keptKeys()).toEqual([AV]);
  });
});

describe('D67: storage that is full or cannot be read', () => {
  /** A full storage: a value longer than `room` characters is refused, as a browser does (the value before it stays). */
  function full(room: number): void {
    const set = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (v.length > room) throw new DOMException('full', 'QuotaExceededError');
      set.call(this, k, v);
    });
  }

  it('pictures that did not fit stay in this window when "Remember me" goes off (storage holds the older list)', () => {
    saveAvatar(SHOP, AVATAR, true);
    saveWear(SHOP, AVATAR.id, 'p1', 'ONE', true);
    full(localStorage.getItem(WEAR)!.length + 5);
    saveWear(SHOP, AVATAR.id, 'p2', 'TWO', true);
    saveWear(SHOP, AVATAR.id, 'p3', 'THREE', true);
    // storage still has the list with the first picture only
    expect((JSON.parse(localStorage.getItem(WEAR)!) as Array<{ key: string }>).map((w) => w.key)).toEqual([`${AVATAR.id}:p1`]);
    keepAvatarsInMemoryOnly();
    expect(keptKeys()).toEqual([]);
    expect(loadWear(SHOP, AVATAR.id, 'p1', false)).toBe('ONE');
    expect(loadWear(SHOP, AVATAR.id, 'p2', false)).toBe('TWO');
    expect(loadWear(SHOP, AVATAR.id, 'p3', false)).toBe('THREE');
  });

  it('a new avatar that did not fit stays the avatar of this window: the replaced one does not come back', () => {
    saveAvatar(SHOP, AVATAR, true);
    full(localStorage.getItem(AV)!.length);
    saveAvatar(SHOP, { ...AVATAR, id: 'avatar-2', image: `data:image/png;base64,${'x'.repeat(60)}` }, true);
    expect((JSON.parse(localStorage.getItem(AV)!) as KeptAvatar).id).toBe('avatar-1');
    keepAvatarsInMemoryOnly();
    expect(loadAvatar(SHOP, false)?.id).toBe('avatar-2');
    expect(keptKeys()).toEqual([]);
  });

  it('a value that fits again later is storage\'s own again: after that, off takes what storage holds', () => {
    saveAvatar(SHOP, AVATAR, true);
    saveWear(SHOP, AVATAR.id, 'p1', 'ONE', true);
    full(localStorage.getItem(WEAR)!.length + 5);
    saveWear(SHOP, AVATAR.id, 'p2', 'TWO', true);
    vi.restoreAllMocks();
    // room again: the next picture is stored, with the ones before it
    saveWear(SHOP, AVATAR.id, 'p3', 'THREE', true);
    // another page of the embed then stores a list of its own
    localStorage.setItem(WEAR, JSON.stringify([{ key: `${AVATAR.id}:p9`, image: 'NINE' }]));
    keepAvatarsInMemoryOnly();
    expect(loadWear(SHOP, AVATAR.id, 'p9', false)).toBe('NINE');
    expect(loadWear(SHOP, AVATAR.id, 'p3', false)).toBeNull();
  });

  it('on again with a full storage: what fits is stored, the rest stays in this window; off then keeps this window\'s copy', () => {
    keepAvatarsInMemoryOnly();
    saveAvatar(SHOP, AVATAR, false);
    saveWear(SHOP, AVATAR.id, 'p1', 'W'.repeat(400), false);
    full(200);
    // another page of the embed stored an (older, empty) picture list meanwhile
    localStorage.setItem(WEAR, '[]');
    expect(() => keepAvatarsInStorage()).not.toThrow();
    expect(keptKeys()).toEqual([AV, WEAR]);
    expect(localStorage.getItem(WEAR)).toBe('[]');
    expect(loadWear(SHOP, AVATAR.id, 'p1', false)).toBe('W'.repeat(400));
    keepAvatarsInMemoryOnly();
    expect(keptKeys()).toEqual([]);
    expect(loadWear(SHOP, AVATAR.id, 'p1', false)).toBe('W'.repeat(400));
    expect(loadAvatar(SHOP, false)?.id).toBe('avatar-1');
  });

  it('a key that cannot be read when "Remember me" goes off still leaves storage', () => {
    saveAvatar(SHOP, AVATAR, true);
    saveTone(SHOP, 'warm', true);
    resetAvatarStoreForTests(); // a later visit
    const get = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, k: string) {
      if (k.includes('.tone.')) throw new Error('read failed');
      return get.call(this, k);
    });
    keepAvatarsInMemoryOnly();
    vi.restoreAllMocks();
    expect(keptKeys()).toEqual([]);
    expect(loadAvatar(SHOP, false)?.id).toBe('avatar-1');
  });
});
