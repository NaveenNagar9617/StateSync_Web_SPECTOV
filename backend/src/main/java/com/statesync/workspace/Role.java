package com.statesync.workspace;

public enum Role {
    OWNER,
    EDITOR,
    VIEWER;

    public boolean canEdit() {
        return this == OWNER || this == EDITOR;
    }

    public boolean isOwner() {
        return this == OWNER;
    }
}
