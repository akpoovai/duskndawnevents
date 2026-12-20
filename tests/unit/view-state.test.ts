import { describe, expect, it } from "vitest";
import {
  applyLoadedFolderMedia,
  claimSingleSubmit,
  displayedClientPhone,
  folderSelectionState,
  releaseSubmit,
  shouldStartGalleryLoad,
} from "../../app/lib/studio/view-state";

describe("gallery folder selection", () => {
  it("clears the previous folder immediately and drops its late response", () => {
    const previous = [{ assetId: "a", subGalleryId: "folder-a" }];
    const selection = folderSelectionState(previous, "folder-b", "folder-a");
    expect(selection.changed).toBe(true);
    expect(selection.items).toEqual([]);

    const stale = applyLoadedFolderMedia({
      requestId: 1,
      latestRequestId: 2,
      requestedFolderId: "folder-a",
      selectedFolderId: "folder-b",
      items: previous,
    });
    const current = applyLoadedFolderMedia({
      requestId: 2,
      latestRequestId: 2,
      requestedFolderId: "folder-b",
      selectedFolderId: "folder-b",
      items: [{ assetId: "b", subGalleryId: "folder-b" }],
    });

    expect(stale).toBeNull();
    expect(current).toEqual([{ assetId: "b", subGalleryId: "folder-b" }]);
  });
});

describe("create gallery", () => {
  it("loads a gallery once when the client name is stored for the same event", () => {
    let loadedEventId = "";
    let loads = 0;
    const notice = (eventId: string) => {
      if (!shouldStartGalleryLoad(loadedEventId, eventId)) return;
      loadedEventId = eventId;
      loads += 1;
    };

    notice("event-1");
    notice("event-1");
    expect(loads).toBe(1);
  });

  it("accepts one create submission at a time", () => {
    const state = { pending: false };
    expect(claimSingleSubmit(state)).toBe(true);
    expect(claimSingleSubmit(state)).toBe(false);
    releaseSubmit(state);
    expect(claimSingleSubmit(state)).toBe(true);
  });
});

describe("event form phone", () => {
  it("keeps a typed phone when stored client data reloads", () => {
    expect(displayedClientPhone("9344131116", "")).toBe("9344131116");
    expect(displayedClientPhone("9344131116", "9000000000")).toBe("9344131116");
    expect(displayedClientPhone(null, "9000000000")).toBe("9000000000");
    expect(displayedClientPhone(null, undefined)).toBe("");
  });
});
