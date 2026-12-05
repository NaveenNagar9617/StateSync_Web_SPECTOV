package com.statesync.sync;

import java.util.UUID;

public interface SyncRealtimeNotifier {
    void notifyWorkspaceChanged(UUID workspaceId, long latestSeq);
    default void notifySessionChanged(UUID workspaceId, UUID deviceId) {}
    default void notifyMembershipChanged(UUID workspaceId) {}
}
