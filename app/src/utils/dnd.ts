import {
  closestCorners,
  pointerWithin,
  type CollisionDetection,
} from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import type { TierListData } from '../types/tier';

export const UNRANKED_CONTAINER_ID = 'unranked';
const CONTAINER_PREFIX = 'container:';

export function toContainerDndId(containerId: string): string {
  return `${CONTAINER_PREFIX}${containerId}`;
}

export function fromContainerDndId(dndId: string): string | null {
  if (!dndId.startsWith(CONTAINER_PREFIX)) {
    return null;
  }
  return dndId.slice(CONTAINER_PREFIX.length);
}

export function isContainerDndId(dndId: string): boolean {
  return dndId.startsWith(CONTAINER_PREFIX);
}

export function findItemContainer(
  tierList: TierListData,
  itemId: string,
): string | null {
  if (tierList.unrankedOrder.includes(itemId)) {
    return UNRANKED_CONTAINER_ID;
  }
  for (const tier of tierList.tiers) {
    if (tier.items.includes(itemId)) {
      return tier.id;
    }
  }
  return null;
}

export function resolveOverContainer(
  tierList: TierListData,
  overDndId: string,
): string | null {
  const explicitContainer = fromContainerDndId(overDndId);
  if (explicitContainer !== null) {
    return explicitContainer;
  }
  return findItemContainer(tierList, overDndId);
}

export function moveItemBetweenContainers(
  tierList: TierListData,
  activeId: string,
  fromContainer: string,
  toContainer: string,
  overDndId: string,
): TierListData {
  if (fromContainer === toContainer) {
    return tierList;
  }

  const removeFromList = (list: string[]) =>
    list.filter((id) => id !== activeId);

  const insertIntoList = (list: string[]) => {
    const cleaned = list.filter((id) => id !== activeId);
    if (isContainerDndId(overDndId)) {
      return [...cleaned, activeId];
    }
    const overIndex = cleaned.indexOf(overDndId);
    if (overIndex === -1) {
      return [...cleaned, activeId];
    }
    const next = [...cleaned];
    next.splice(overIndex, 0, activeId);
    return next;
  };

  const nextUnranked =
    fromContainer === UNRANKED_CONTAINER_ID
      ? removeFromList(tierList.unrankedOrder)
      : toContainer === UNRANKED_CONTAINER_ID
        ? insertIntoList(tierList.unrankedOrder)
        : tierList.unrankedOrder;

  const nextTiers = tierList.tiers.map((tier) => {
    if (tier.id === fromContainer) {
      return { ...tier, items: removeFromList(tier.items) };
    }
    if (tier.id === toContainer) {
      return { ...tier, items: insertIntoList(tier.items) };
    }
    return tier;
  });

  return {
    ...tierList,
    tiers: nextTiers,
    unrankedOrder: nextUnranked,
  };
}

export function reorderItemInContainer(
  tierList: TierListData,
  containerId: string,
  activeId: string,
  overId: string,
): TierListData {
  if (activeId === overId || isContainerDndId(overId)) {
    return tierList;
  }

  if (containerId === UNRANKED_CONTAINER_ID) {
    const oldIndex = tierList.unrankedOrder.indexOf(activeId);
    const newIndex = tierList.unrankedOrder.indexOf(overId);
    if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
      return tierList;
    }
    return {
      ...tierList,
      unrankedOrder: arrayMove(tierList.unrankedOrder, oldIndex, newIndex),
    };
  }

  const tierIndex = tierList.tiers.findIndex((t) => t.id === containerId);
  if (tierIndex === -1) {
    return tierList;
  }
  const tier = tierList.tiers[tierIndex];
  const oldIndex = tier.items.indexOf(activeId);
  const newIndex = tier.items.indexOf(overId);
  if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
    return tierList;
  }

  const nextTiers = [...tierList.tiers];
  nextTiers[tierIndex] = {
    ...tier,
    items: arrayMove(tier.items, oldIndex, newIndex),
  };
  return {
    ...tierList,
    tiers: nextTiers,
  };
}

function areStringArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function hasPlacementChanged(
  before: TierListData,
  after: TierListData,
): boolean {
  if (!areStringArraysEqual(before.unrankedOrder, after.unrankedOrder)) {
    return true;
  }
  if (before.tiers.length !== after.tiers.length) {
    return true;
  }
  for (let i = 0; i < before.tiers.length; i++) {
    if (before.tiers[i].id !== after.tiers[i].id) {
      return true;
    }
    if (!areStringArraysEqual(before.tiers[i].items, after.tiers[i].items)) {
      return true;
    }
  }
  return false;
}

export const tierCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) {
    const itemCollisions = pointerCollisions.filter(
      (collision) => !isContainerDndId(String(collision.id)),
    );
    if (itemCollisions.length > 0) {
      return itemCollisions;
    }
    return pointerCollisions;
  }
  return closestCorners(args);
};
