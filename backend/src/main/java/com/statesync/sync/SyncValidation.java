package com.statesync.sync;

import com.statesync.sync.OpLog.OpType;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

public final class SyncValidation {

    private static final Pattern WIDGET_DELETE_PATTERN = Pattern.compile("^widgets/([0-9a-fA-F-]{36})$");
    private static final Pattern WIDGET_FIELD_PATTERN = Pattern.compile(
            "^widgets/([0-9a-fA-F-]{36})/(_exists|type|title|metric|groupBy|color|order)$");
    private static final Pattern IDENTIFIER_PATTERN = Pattern.compile("^[a-zA-Z0-9_]{1,64}$");
    private static final Pattern HEX_COLOR_PATTERN = Pattern.compile("^#[0-9a-fA-F]{6}$");

    private static final Set<String> ALLOWED_DATA_SOURCES = Set.of("sales", "signups");
    private static final Set<String> ALLOWED_WIDGET_TYPES = Set.of("kpi", "bar", "line", "table");

    private SyncValidation() {}

    public static Optional<String> validateOp(OpType type, String path, JsonNode value) {
        if (type == OpType.DELETE) {
            Optional<UUID> widgetId = extractDeleteWidgetId(path);
            if (widgetId.isEmpty()) {
                return Optional.of("DELETE path must match widgets/{uuid}");
            }
            return Optional.empty();
        }

        // SET validation
        if ("dashboard/status".equals(path)) {
            return Optional.of("Clients may not SET dashboard/status directly");
        }
        if ("dashboard/title".equals(path)) {
            if (value == null || !value.isString()) {
                return Optional.of("dashboard/title must be a string");
            }
            if (value.asString().length() > 200) {
                return Optional.of("dashboard/title exceeds 200 characters");
            }
            return Optional.empty();
        }
        if ("dashboard/dataSource".equals(path)) {
            if (value == null || !value.isString() || !ALLOWED_DATA_SOURCES.contains(value.asString())) {
                return Optional.of("dashboard/dataSource must be 'sales' or 'signups'");
            }
            return Optional.empty();
        }

        Matcher m = WIDGET_FIELD_PATTERN.matcher(path);
        if (!m.matches()) {
            return Optional.of("Path not allowed: " + path);
        }
        try {
            UUID.fromString(m.group(1));
        } catch (IllegalArgumentException ex) {
            return Optional.of("Invalid widget UUID in path");
        }

        String field = m.group(2);
        if (value == null || value.isNull()) {
            return Optional.of("Value is required for " + field);
        }

        return switch (field) {
            case "_exists" -> value.isBoolean()
                    ? Optional.empty()
                    : Optional.of("_exists must be boolean");
            case "type" -> (value.isString() && ALLOWED_WIDGET_TYPES.contains(value.asString()))
                    ? Optional.empty()
                    : Optional.of("Widget type must be kpi, bar, line, or table");
            case "title" -> (value.isString() && value.asString().length() <= 160)
                    ? Optional.empty()
                    : Optional.of("Widget title must be a string <= 160 characters");
            case "metric", "groupBy" -> (value.isString() && IDENTIFIER_PATTERN.matcher(value.asString()).matches())
                    ? Optional.empty()
                    : Optional.of(field + " must be a valid field identifier");
            case "color" -> (value.isString() && HEX_COLOR_PATTERN.matcher(value.asString()).matches())
                    ? Optional.empty()
                    : Optional.of("color must be a 6-digit hex code like #6366f1");
            case "order" -> (value.isNumber() && Double.isFinite(value.doubleValue()))
                    ? Optional.empty()
                    : Optional.of("order must be a finite number");
            default -> Optional.of("Unknown widget field: " + field);
        };
    }

    public static Optional<UUID> extractDeleteWidgetId(String path) {
        Matcher m = WIDGET_DELETE_PATTERN.matcher(path);
        if (!m.matches()) {
            return Optional.empty();
        }
        try {
            return Optional.of(UUID.fromString(m.group(1)));
        } catch (IllegalArgumentException ex) {
            return Optional.empty();
        }
    }

    public static Optional<WidgetPathParts> parseWidgetFieldPath(String path) {
        Matcher m = WIDGET_FIELD_PATTERN.matcher(path);
        if (!m.matches()) {
            return Optional.empty();
        }
        try {
            return Optional.of(new WidgetPathParts(UUID.fromString(m.group(1)), m.group(2)));
        } catch (IllegalArgumentException ex) {
            return Optional.empty();
        }
    }

    public record WidgetPathParts(UUID widgetId, String field) {}
}
