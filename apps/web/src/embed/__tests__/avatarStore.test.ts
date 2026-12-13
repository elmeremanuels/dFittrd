// @vitest-environment jsdom
/**
 * D66: where the avatar store keeps things once "Remember me" was switched in this page. A picture can be underway
 * for half a minute, and the card that asked for it passes on the setting as it stood at the tap.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { keepAvatarsInMemoryOnly, keepAvatarsInStorage, loadAvatar, loadTone, loadWear, resetAvatarStoreForTests, saveAvatar, saveTone, saveWear, type KeptAvatar } from '../avatarStore';

const SHOP = '00000000-0000-4000-8000-0000000000e1';
const AVATAR = { id: 'avatar-1', image: 'data:image/png;base64,AVATAR', ref: { waist: 1, hip: 1 }, family: 'female', bust: 'average' } as unknown as KeptAvatar;
const keptKeys = (): string[] => Object.keys(localStorage).filter((k) => k.startsWith('curtain.avatar')).sort();
const AV = `curtain.avatar.v1.${SHOP}`;
const TONE = `curtain.avatar.tone.v1.${SHOP}`;
const WEAR = `curtain.avatarwear.v1.${SHOP}`;

afterEach(() => {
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
