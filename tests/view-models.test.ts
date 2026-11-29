import { describe, expect, it } from "vitest";
import type { AppNotification, Store, UserBenefit } from "@/lib/types";
import {
  countUnreadNotifications,
  isNotificationVisible,
  type NotificationVisibilityOptions,
  notificationCategory,
  notificationGroupLabel,
  notificationHref,
  storeForNotification,
} from "@/lib/domain/notification-view";
import {
  DEFAULT_WATCH_SETTINGS,
  isStoreMuted,
  passesWatchSettings,
  watchSettingsFromRow,
  watchSettingsToRow,
} from "@/lib/domain/watchlist-settings";
import { groupAvailableByUrgency, URGENCY_LABELS } from "@/lib/domain/personal-feed";

const NOW = new Date("2026-11-29T12:00:00Z").getTime();

function notification(partial: Partial<AppNotification> = {}): AppNotification {
  return {
    id: "n1",
    user_id: "user-1",
    type: "waitlist_benefit_available",
    title: "כותרת",
    body: "גוף",
    link: null,
    read_at: null,
    created_at: "2026-11-29T08:00:00Z",
    ...partial,
  };
}

function store(partial: Partial<Store> = {}): Store {
  return {
    id: "store-1",
    slug: "shufersal",
    name: "Shufersal",
    name_he: "שופרסל",
    benefit_type: "percentage",
    discount_value: "20% הנחה",
    ...partial,
  } as Store;
}

function benefit(partial: Partial<UserBenefit> = {}): UserBenefit {
  return {
    id: "benefit-1",
    store_id: "store-1",
    window_start_date: "2026-11-01",
    window_end_date: "2026-11-30",
    status: "active",
    ...partial,
  } as UserBenefit;
}

const visibleTypes = { waitlist: true, requests: true, reminders: true };

function opts(
  partial: Partial<NotificationVisibilityOptions> = {}
): NotificationVisibilityOptions {
  return { stores: [], notificationTypes: visibleTypes, watchSettings: {}, ...partial };
}

describe("notification view", () => {
  it("groups types into waitlist, requests and system", () => {
    expect(notificationCategory("waitlist_benefit_available")).toBe("waitlist");
    expect(notificationCategory("report_created")).toBe("requests");
    expect(notificationCategory("request_accepted")).toBe("requests");
    expect(notificationCategory("system_update")).toBe("system");
  });

  it("rewrites request links into the static view route", () => {
    expect(notificationHref(notification({ link: "/requests/abc-123" }))).toBe(
      "/requests/view?id=abc-123"
    );
    expect(notificationHref(notification({ link: "/dashboard" }))).toBe("/dashboard");
    expect(notificationHref(notification({ link: null }))).toBeNull();
  });

  it("finds the store of a waitlist notification by slug, tolerating a trailing slash", () => {
    const stores = [store()];
    expect(storeForNotification(notification({ link: "/stores/shufersal/" }), stores)?.id).toBe(
      "store-1"
    );
    expect(storeForNotification(notification({ link: "/stores/other/" }), stores)).toBeUndefined();
    // Other notification types never resolve to a store, even with a store link.
    expect(
      storeForNotification(
        notification({ type: "request_accepted", link: "/stores/shufersal/" }),
        stores
      )
    ).toBeUndefined();
  });

  it("labels the group with the store name when it can, otherwise by category", () => {
    const stores = [store()];
    expect(
      notificationGroupLabel(notification({ link: "/stores/shufersal/" }), stores)
    ).toBe("שופרסל");
    expect(notificationGroupLabel(notification({ type: "request_accepted" }), stores)).toBe(
      "בקשות ועדכונים"
    );
    expect(notificationGroupLabel(notification({ type: "system_update" }), stores)).toBe("מערכת");
  });

  it("hides a waitlist notification when the user turned that type off", () => {
    const n = notification();
    expect(isNotificationVisible(n, opts())).toBe(true);
    expect(
      isNotificationVisible(n, opts({ notificationTypes: { ...visibleTypes, waitlist: false } }))
    ).toBe(false);
    // Requests can be muted too; system messages always stay visible.
    expect(
      isNotificationVisible(
        notification({ type: "request_accepted" }),
        opts({ notificationTypes: { ...visibleTypes, requests: false } })
      )
    ).toBe(false);
    expect(
      isNotificationVisible(
        notification({ type: "system_update" }),
        opts({ notificationTypes: { waitlist: false, requests: false, reminders: false } })
      )
    ).toBe(true);
  });

  it("hides notifications from a muted store until the mute expires", () => {
    const stores = [store()];
    const n = notification({ link: "/stores/shufersal/" });
    const watchSettings = {
      "store-1": { ...DEFAULT_WATCH_SETTINGS, mutedUntil: "2026-11-29T18:00:00Z" },
    };
    const options = { stores, notificationTypes: visibleTypes, watchSettings, now: NOW };

    expect(isNotificationVisible(n, options)).toBe(false);
    expect(isNotificationVisible(n, { ...options, showMuted: true })).toBe(true);
    // A mute that already ended no longer hides anything.
    expect(
      isNotificationVisible(n, {
        ...options,
        watchSettings: {
          "store-1": { ...DEFAULT_WATCH_SETTINGS, mutedUntil: "2026-11-29T09:00:00Z" },
        },
      })
    ).toBe(true);
  });

  it("counts only the current user's unread and visible notifications", () => {
    const notifications = [
      notification({ id: "a" }),
      notification({ id: "b", read_at: "2026-11-29T09:00:00Z" }),
      notification({ id: "c", type: "request_accepted" }),
      notification({ id: "d", user_id: "user-2" }),
    ];
    expect(
      countUnreadNotifications(notifications, "user-1", opts())
    ).toBe(2);
    expect(
      countUnreadNotifications(
        notifications,
        "user-1",
        opts({ notificationTypes: { ...visibleTypes, requests: false } })
      )
    ).toBe(1);
  });
});

describe("watch settings", () => {
  it("reads database nulls into UI defaults", () => {
    expect(
      watchSettingsFromRow({
        store_id: "store-1",
        min_discount_percent: null,
        only_verified: null,
        muted_until: null,
      })
    ).toEqual({ minDiscountPercent: null, onlyVerified: false, mutedUntil: null });

    expect(
      watchSettingsFromRow({
        store_id: "store-1",
        min_discount_percent: "15" as unknown as number,
        only_verified: true,
        muted_until: "2026-12-01T00:00:00Z",
      })
    ).toEqual({
      minDiscountPercent: 15,
      onlyVerified: true,
      mutedUntil: "2026-12-01T00:00:00Z",
    });
  });

  it("round-trips through the waitlist columns", () => {
    const settings = { minDiscountPercent: 10, onlyVerified: true, mutedUntil: null };
    expect(watchSettingsFromRow({ store_id: "store-1", ...watchSettingsToRow(settings) } as never)).toEqual(
      settings
    );
  });

  it("treats a mute as active only until its timestamp", () => {
    expect(isStoreMuted(undefined, NOW)).toBe(false);
    expect(isStoreMuted({ ...DEFAULT_WATCH_SETTINGS, mutedUntil: null }, NOW)).toBe(false);
    expect(
      isStoreMuted({ ...DEFAULT_WATCH_SETTINGS, mutedUntil: "2026-11-29T12:00:01Z" }, NOW)
    ).toBe(true);
    expect(
      isStoreMuted({ ...DEFAULT_WATCH_SETTINGS, mutedUntil: "2026-11-29T11:59:59Z" }, NOW)
    ).toBe(false);
  });

  it("applies the verified-only and minimum-discount filters to a benefit", () => {
    const s = store();
    const b = benefit();
    expect(passesWatchSettings(s, b, undefined)).toBe(true);
    expect(passesWatchSettings(s, b, DEFAULT_WATCH_SETTINGS)).toBe(true);

    expect(
      passesWatchSettings(s, { ...b, is_verified: false } as UserBenefit, {
        ...DEFAULT_WATCH_SETTINGS,
        onlyVerified: true,
      })
    ).toBe(false);
    expect(
      passesWatchSettings(s, b, { ...DEFAULT_WATCH_SETTINGS, minDiscountPercent: 25 })
    ).toBe(false);
    expect(
      passesWatchSettings(s, b, { ...DEFAULT_WATCH_SETTINGS, minDiscountPercent: 15 })
    ).toBe(true);
    // The threshold is a percentage filter, so it does not apply elsewhere.
    expect(
      passesWatchSettings(
        store({ benefit_type: "fixed_amount" }),
        b,
        { ...DEFAULT_WATCH_SETTINGS, minDiscountPercent: 90 }
      )
    ).toBe(true);
  });
});

describe("personal feed urgency grouping", () => {
  it("keeps labels and buckets rows by days left, capped at the limit", () => {
    expect(URGENCY_LABELS.today).toBe("נגמר היום או מחר");
    const benefits = [
      benefit({ id: "today", window_end_date: "2026-11-30" }),
      benefit({ id: "soon", window_end_date: "2026-12-02" }),
      benefit({ id: "week", window_end_date: "2026-12-05" }),
      benefit({ id: "later", window_end_date: "2026-12-20" }),
    ];
    const { groups, remaining } = groupAvailableByUrgency(benefits, "2026-11-29", 3);
    expect(groups.map((g) => g.key)).toEqual(["today", "soon", "week"]);
    expect(groups.flatMap((g) => g.items.map((b) => b.id))).toEqual(["today", "soon", "week"]);
    expect(remaining).toBe(1);
  });

  it("clamps an already-expired window to the 'today' bucket", () => {
    const { groups } = groupAvailableByUrgency(
      [benefit({ id: "expired", window_end_date: "2026-11-20" })],
      "2026-11-29"
    );
    expect(groups[0].key).toBe("today");
  });
});
