// UPDATED 18-Mar-2026 — Trim icons from screenshot (⭠ ✂ ⭢) + stylish icons (🎥 ⦿ 📥 📑) + camera/centre/dropify/dupl in ONE super-tight row
// QuickTools_Bipin.jsx
// Single-instance UI: works as dockable panel or floating palette.

var BipinStudioCore = (function () {
    // Optional diagnostics: keep false for normal use.
    var QT_DEBUG_TOAST = false;
    var QT_LAST_RENDER_ERROR = "";

    function debugToast(msg) {
        if (!QT_DEBUG_TOAST) return;
        var text = "QuickTools: " + String(msg || "");
        try { app.setSDKEventMessage(text, "info"); } catch (e1) {}
        try { $.writeln(text); } catch (e2) {}
    }

    function getActiveComp() {
        var comp = app.project && app.project.activeItem;
        if (!comp || !(comp instanceof CompItem)) {
            alert("Select a composition first.");
            return null;
        }
        return comp;
    }

    function getPluginCompatibilityReport(comp) {
        var report = {
            checkedLayers: 0,
            missing: [],
            missingEffects: [],
            external: [],
            seenExternal: {}
        };
        if (!comp || !(comp instanceof CompItem)) return report;

        for (var li = 1; li <= comp.numLayers; li++) {
            var layer = comp.layer(li);
            if (!layer) continue;
            report.checkedLayers++;

            var effects = null;
            try { effects = layer.property("ADBE Effect Parade"); } catch (eEffects) { effects = null; }
            if (!effects) continue;

            var effectCount = 0;
            try { effectCount = effects.numProperties || 0; } catch (eCount) { effectCount = 0; }
            for (var ei = 1; ei <= effectCount; ei++) {
                var effect = null;
                try { effect = effects.property(ei); } catch (eEffect) { effect = null; }
                if (!effect) continue;

                var effectName = "Unnamed effect";
                var matchName = "";
                try { effectName = String(effect.name || effectName); } catch (eEffectName) {}
                try { matchName = String(effect.matchName || ""); } catch (eMatchName) {}

                var identity = (effectName + " " + matchName).toLowerCase();
                if (identity.indexOf("missing") >= 0 || identity.indexOf("error") >= 0) {
                    var missingLabel = layer.name + "  →  " + effectName +
                        (matchName ? " [" + matchName + "]" : "");
                    report.missing.push(missingLabel);
                    report.missingEffects.push({
                        layer: layer,
                        effect: effect,
                        name: effectName,
                        matchName: matchName,
                        label: missingLabel
                    });
                    continue;
                }

                // ADBE is Adobe's built-in effect namespace. Other match
                // names are reported as external/plugin effects so the user
                // can verify portability on another machine.
                if (matchName && matchName.indexOf("ADBE") !== 0) {
                    var externalKey = matchName + "|" + effectName;
                    if (!report.seenExternal[externalKey]) {
                        report.seenExternal[externalKey] = true;
                        report.external.push(effectName + " [" + matchName + "]");
                    }
                }
            }
        }
        return report;
    }

    function formatPluginCompatibilityReport(comp, report) {
        var lines = [];
        lines.push("Composition: " + (comp ? comp.name : "None"));
        lines.push("Layers checked: " + report.checkedLayers);
        lines.push("");

        if (report.missing.length > 0) {
            lines.push("MISSING OR ERROR EFFECTS (" + report.missing.length + "):");
            for (var i = 0; i < report.missing.length; i++) lines.push("• " + report.missing[i]);
        } else {
            lines.push("MISSING OR ERROR EFFECTS: none found");
        }

        lines.push("");
        if (report.external.length > 0) {
            lines.push("EXTERNAL / THIRD-PARTY EFFECTS:");
            for (var j = 0; j < report.external.length; j++) lines.push("• " + report.external[j]);
            lines.push("");
            lines.push("These effects appear to be installed in this AE system.");
            lines.push("The same plugins must be installed on another machine to render identically.");
        } else {
            lines.push("EXTERNAL / THIRD-PARTY EFFECTS: none detected");
        }

        return lines.join("\n");
    }

    function openPluginCompatibilityWindow() {
        var comp = getActiveComp();
        if (!comp) return;

        var report = getPluginCompatibilityReport(comp);
        var w = new Window("dialog", "Plugin Compatibility Checker");
        w.orientation = "column";
        w.alignChildren = ["fill", "top"];
        w.spacing = 8;
        w.margins = 12;

        var title = w.add("statictext", undefined, "Plugin and effect compatibility report");
        title.alignment = ["fill", "top"];
        var info = w.add("statictext", undefined,
            "Scans the active composition for missing effects and external plugins.");
        info.alignment = ["fill", "top"];

        var reportBox = w.add("edittext", undefined, formatPluginCompatibilityReport(comp, report), {
            multiline: true,
            readonly: true,
            scrolling: true
        });
        reportBox.preferredSize = [520, 300];
        reportBox.alignment = ["fill", "fill"];

        var buttons = w.add("group");
        buttons.orientation = "row";
        buttons.alignment = ["fill", "center"];
        var rescanBtn = buttons.add("button", undefined, "Rescan");
        rescanBtn.preferredSize = [80, 24];
        var closeBtn = buttons.add("button", undefined, "Close", { name: "cancel" });
        closeBtn.preferredSize = [80, 24];

        rescanBtn.onClick = function () {
            report = getPluginCompatibilityReport(comp);
            reportBox.text = formatPluginCompatibilityReport(comp, report);
        };
        closeBtn.onClick = function () { w.close(); };

        try { w.center(); } catch (eCenterPlugin) {}
        w.show();
    }

    function runFFmpegTextCommand(ffmpegPath, argumentsText) {
        var path = String(ffmpegPath || "");
        var args = String(argumentsText || "");
        var attempts = [
            'cmd.exe /d /s /c ""' + path + '" ' + args + ' 2>&1"',
            '"' + path + '" ' + args + ' 2>&1'
        ];
        var lastOutput = "";
        for (var i = 0; i < attempts.length; i++) {
            try {
                lastOutput = String(system.callSystem(attempts[i]) || "");
                var lower = lastOutput.toLowerCase();
                if (lastOutput && lower.indexOf("not recognized") < 0 &&
                    lower.indexOf("cannot find the path") < 0) {
                    return lastOutput;
                }
            } catch (eFFmpegTextCommand) {
                lastOutput = eFFmpegTextCommand.toString();
            }
        }
        return lastOutput;
    }

    function getFFmpegDiagnosticReport() {
        var report = {
            path: "",
            version: "",
            encoderOutput: "",
            tests: [
                { name: "H.264", tokens: ["libx264", "h264_nvenc", "h264_amf", "h264_qsv"] },
                { name: "H.265 / HEVC", tokens: ["libx265", "hevc_nvenc", "hevc_amf", "hevc_qsv"] },
                { name: "AV1", tokens: ["libsvtav1", "libaom-av1", "librav1e", "av1_nvenc"] },
                { name: "MP3", tokens: ["libmp3lame"] },
                { name: "WAV", tokens: ["pcm_s16le"] }
            ]
        };

        report.path = resolveFFmpegExecutable() || "";
        if (!report.path) return report;

        try {
            report.version = trimString(runFFmpegTextCommand(report.path, "-hide_banner -version"));
        } catch (eVersion) {
            report.version = "Could not read FFmpeg version: " + eVersion.toString();
        }

        try {
            report.encoderOutput = String(runFFmpegTextCommand(report.path, "-hide_banner -encoders") || "");
        } catch (eEncoders) {
            report.encoderOutput = "Could not read FFmpeg encoders: " + eEncoders.toString();
        }

        var encoderText = report.encoderOutput.toLowerCase();
        for (var i = 0; i < report.tests.length; i++) {
            var test = report.tests[i];
            test.available = false;
            test.found = "";
            for (var j = 0; j < test.tokens.length; j++) {
                if (encoderText.indexOf(test.tokens[j].toLowerCase()) >= 0) {
                    test.available = true;
                    test.found = test.tokens[j];
                    break;
                }
            }
        }
        return report;
    }

    function formatFFmpegDiagnosticReport(report) {
        var lines = [];
        lines.push("FFmpeg path:");
        lines.push(report.path || "Not found");
        lines.push("");
        lines.push("Version:");
        if (report.version) {
            var versionLines = report.version.split(/\r?\n/);
            lines.push(versionLines[0] || report.version);
        } else {
            lines.push("Unavailable");
        }
        lines.push("");
        lines.push("Encoder availability:");
        for (var i = 0; i < report.tests.length; i++) {
            var test = report.tests[i];
            lines.push((test.available ? "OK     " : "MISSING") + "  " + test.name +
                (test.found ? " (" + test.found + ")" : ""));
        }
        lines.push("");
        lines.push("This checks encoder availability, not export quality.");
        return lines.join("\n");
    }

    function openFFmpegDiagnosticWindow() {
        var w = new Window("dialog", "FFmpeg Diagnostics");
        w.orientation = "column";
        w.alignChildren = ["fill", "top"];
        w.spacing = 8;
        w.margins = 12;

        var title = w.add("statictext", undefined, "FFmpeg path, version, and encoder test");
        title.alignment = ["fill", "top"];
        var reportBox = w.add("edittext", undefined, "Checking FFmpeg...", {
            multiline: true,
            readonly: true,
            scrolling: true
        });
        reportBox.preferredSize = [520, 300];

        var buttons = w.add("group");
        buttons.orientation = "row";
        buttons.alignment = ["right", "center"];
        var rescanBtn = buttons.add("button", undefined, "Rescan");
        rescanBtn.preferredSize = [80, 24];
        var closeBtn = buttons.add("button", undefined, "Close", { name: "cancel" });
        closeBtn.preferredSize = [80, 24];

        function rescan() {
            reportBox.text = formatFFmpegDiagnosticReport(getFFmpegDiagnosticReport());
        }
        rescanBtn.onClick = rescan;
        closeBtn.onClick = function () { w.close(); };

        rescan();
        try { w.center(); } catch (eCenterFFmpeg) {}
        w.show();
    }

    function getMissingFootageReport(comp) {
        var missing = [];
        if (!comp || !(comp instanceof CompItem) || !app.project) return missing;

        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            if (!(item instanceof FootageItem)) continue;

            var fileObj = null;
            var pathText = "";
            var isMissing = false;
            try { isMissing = !!item.footageMissing; } catch (eMissingFlag) {}
            try {
                fileObj = item.file;
                if (fileObj) {
                    pathText = fileObj.fsName;
                    if (!fileObj.exists) isMissing = true;
                }
            } catch (eFile) {}
            if (!fileObj && item.mainSource) {
                try {
                    if (item.mainSource.file) {
                        fileObj = item.mainSource.file;
                        pathText = fileObj.fsName;
                        if (!fileObj.exists) isMissing = true;
                    }
                } catch (eMainSourceFile) {}
            }

            // Solids and generated sources have no source file and are not
            // offline media, so skip them.
            if (!fileObj && !isMissing) continue;
            if (!isMissing) continue;

            missing.push({
                item: item,
                itemIndex: i,
                itemId: item.id,
                name: String(item.name || "Missing footage"),
                path: pathText || String(item.name || "Unknown source"),
                usedIn: getFootageUsage(item)
            });
        }
        return missing;
    }

    function getFootageUsage(footageItem) {
        var usage = [];
        if (!footageItem || !app.project) return usage;
        for (var i = 1; i <= app.project.numItems; i++) {
            var comp = app.project.item(i);
            if (!(comp instanceof CompItem)) continue;
            for (var li = 1; li <= comp.numLayers; li++) {
                var layer = comp.layer(li), matches = false;
                try { matches = layer && layer.source === footageItem; } catch (eSource) {}
                if (matches) usage.push(String(comp.name || "Composition") + " / " + String(layer.name || ("Layer " + li)));
                if (usage.length >= 12) return usage;
            }
        }
        return usage;
    }

    function findFileByNameRecursive(folder, fileName) {
        if (!folder || !folder.exists || !fileName) return null;
        var wanted = String(fileName).toLowerCase();
        var entries = [];
        try { entries = folder.getFiles(); } catch (eReadFolder) { return null; }

        for (var i = 0; i < entries.length; i++) {
            var entry = entries[i];
            if (!entry) continue;
            if (entry instanceof Folder) {
                var nested = findFileByNameRecursive(entry, fileName);
                if (nested) return nested;
            } else if (String(entry.name || "").toLowerCase() === wanted) {
                return entry;
            }
        }
        return null;
    }

    function relinkFootageItem(footageItem, replacementFile) {
        if (!footageItem || !replacementFile || !replacementFile.exists) return false;
        try {
            footageItem.replace(replacementFile);
            return true;
        } catch (eReplace) {
            return false;
        }
    }

    function openMissingFootageChecker() {
        var comp = getActiveComp();
        if (!comp) return;

        var w = new Window("dialog", "Missing Footage Checker");
        w.orientation = "column";
        w.alignChildren = ["fill", "top"];
        w.spacing = 8;
        w.margins = 12;

        var title = w.add("statictext", undefined, "Offline footage in the current project");
        title.alignment = ["fill", "top"];
        var info = w.add("statictext", undefined, "Select an item to browse for one replacement, or scan a folder.");
        info.alignment = ["fill", "top"];

        var missingList = w.add("listbox", undefined, [], { numberOfColumns: 1, showHeaders: false });
        missingList.preferredSize = [560, 220];
        missingList.alignment = ["fill", "fill"];

        var status = w.add("statictext", undefined, "Scanning...");
        status.alignment = ["fill", "top"];

        var buttons = w.add("group");
        buttons.orientation = "row";
        buttons.alignment = ["right", "center"];
        var browseBtn = buttons.add("button", undefined, "Browse Selected...");
        browseBtn.preferredSize = [120, 24];
        var relinkFolderBtn = buttons.add("button", undefined, "Relink Folder...");
        relinkFolderBtn.preferredSize = [105, 24];
        var rescanBtn = buttons.add("button", undefined, "Rescan");
        rescanBtn.preferredSize = [75, 24];
        var closeBtn = buttons.add("button", undefined, "Close", { name: "cancel" });
        closeBtn.preferredSize = [75, 24];

        var missing = [];
        function renderMissing() {
            missing = getMissingFootageReport(comp);
            missingList.removeAll();
            for (var i = 0; i < missing.length; i++) {
                var row = missingList.add("item", missing[i].name + "  →  " + missing[i].path);
                row._missingEntry = missing[i];
            }
            status.text = missing.length > 0
                ? (missing.length + " missing footage item(s) found.")
                : "No missing footage found.";
            browseBtn.enabled = missing.length > 0;
            relinkFolderBtn.enabled = missing.length > 0;
        }

        browseBtn.onClick = function () {
            var row = missingList.selection;
            if (!row || !row._missingEntry) {
                alert("Select one missing item first.");
                return;
            }
            var replacement = File.openDialog("Choose replacement footage");
            if (!replacement || !replacement.exists) return;
            if (!relinkFootageItem(row._missingEntry.item, replacement)) {
                alert("After Effects could not replace this footage item.");
                return;
            }
            renderMissing();
        };

        relinkFolderBtn.onClick = function () {
            var folder = Folder.selectDialog("Choose a folder to search for missing footage");
            if (!folder) return;
            var relinked = 0;
            for (var i = 0; i < missing.length; i++) {
                var entry = missing[i];
                var sourceName = String(entry.path || entry.name).replace(/^.*[\\\/]/, "");
                var found = findFileByNameRecursive(folder, sourceName);
                if (found && relinkFootageItem(entry.item, found)) relinked++;
            }
            renderMissing();
            status.text = "Relinked " + relinked + " item(s).";
        };

        rescanBtn.onClick = renderMissing;
        closeBtn.onClick = function () { w.close(); };
        renderMissing();
        try { w.center(); } catch (eCenterMissing) {}
        w.show();
    }

    // The last layer selection is remembered per composition. CEP cannot ask
    // After Effects for a "last clicked" layer after the timeline selection is
    // cleared, so the panel polls bsRememberSelection while it is open. Every
    // bridge action then restores that selection before running, which lets
    // trim, split, extend, and the other layer tools auto-resolve it.
    var bsSelectionMemory = {};

    function bsRememberLayers(comp, layers) {
        if (!comp || !layers || !layers.length) return;
        var keep = [];
        for (var i = 0; i < layers.length; i++) {
            try {
                if (layers[i] && layers[i].id !== undefined) keep.push(layers[i]);
            } catch (eLayer) {}
        }
        if (keep.length) {
            try { bsSelectionMemory["c" + comp.id] = { comp: comp, layers: keep }; } catch (eStore) {}
        }
    }

    function bsRecalledLayers(comp) {
        if (!comp) return null;
        var record = null;
        try { record = bsSelectionMemory["c" + comp.id]; } catch (eRead) {}
        if (!record || !record.layers || !record.layers.length) return null;
        var out = [];
        for (var i = 0; i < record.layers.length; i++) {
            var layer = record.layers[i];
            try {
                if (layer && layer.containingComp && layer.containingComp.id === comp.id && layer.index > 0) out.push(layer);
            } catch (eLayer) {}
        }
        return out.length ? out : null;
    }

    function bsRestoreLastSelection(comp) {
        if (!comp) comp = app.project && app.project.activeItem;
        if (!comp || !(comp instanceof CompItem)) return null;
        var current = comp.selectedLayers;
        if (current && current.length) {
            bsRememberLayers(comp, current);
            return current;
        }
        var saved = bsRecalledLayers(comp);
        if (!saved || !saved.length) return null;
        for (var i = 0; i < saved.length; i++) {
            try { saved[i].selected = true; } catch (eSelect) {}
        }
        return saved;
    }

    function bsRememberSelection() {
        try {
            var comp = app.project && app.project.activeItem;
            if (comp && comp instanceof CompItem) {
                var layers = comp.selectedLayers;
                if (layers && layers.length) bsRememberLayers(comp, layers);
            }
        } catch (eRemember) {}
        return bsResult(true, "");
    }

    function getSelectedLayers(comp) {
        var layers = comp.selectedLayers;
        if (layers && layers.length) {
            bsRememberLayers(comp, layers);
            return layers;
        }
        var saved = bsRestoreLastSelection(comp);
        if (saved && saved.length) return saved;
        alert("Select one or more layers.");
        return null;
    }

    function clearPresetPropertySelection(group) {
        if (!group) return;
        var isLeaf = false;
        var isPropertyBase = false;
        try {
            isPropertyBase = group.propertyType !== undefined;
            isLeaf = (group.propertyType === PropertyType.PROPERTY);
        } catch (eLeaf) {}
        if (isLeaf) {
            try { group.selected = false; } catch (eClearLeaf) {}
            return;
        }

        // Property groups can also be selected in After Effects (for example,
        // Text Animator 1, a mask, or Shape Contents). Clear those selections
        // as well so only the choices made in our preset dialog are exported.
        if (isPropertyBase) {
            try { group.selected = false; } catch (eClearGroup) {}
        }

        var n = 0;
        try { n = group.numProperties || 0; } catch (eCount) {}
        for (var i = 1; i <= n; i++) {
            try { clearPresetPropertySelection(group.property(i)); } catch (eChild) {}
        }
    }

    function getPresetEffectChoices(layers) {
        var choices = [];
        if (!layers) return choices;

        function getEffectDetails(group) {
            var details = { keyframes: 0, expressions: 0 };
            if (!group) return details;
            var isLeaf = false;
            try { isLeaf = (group.propertyType === PropertyType.PROPERTY); } catch (eLeafDetails) {}
            if (isLeaf) {
                try {
                    if (group.numKeys !== undefined) details.keyframes = group.numKeys || 0;
                } catch (eKeyCountDetails) {}
                try {
                    if (group.expressionEnabled && String(group.expression || "") !== "") {
                        details.expressions = 1;
                    }
                } catch (eExpressionDetails) {}
                return details;
            }

            var count = 0;
            try { count = group.numProperties || 0; } catch (eCountDetails) {}
            for (var p = 1; p <= count; p++) {
                var child = null;
                try { child = group.property(p); } catch (eChildDetails) {}
                if (!child) continue;
                var childDetails = getEffectDetails(child);
                details.keyframes += childDetails.keyframes;
                details.expressions += childDetails.expressions;
            }
            return details;
        }

        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            var effects = null;
            try { effects = layer.property("ADBE Effect Parade"); } catch (eEffectsChoices) {}
            if (!effects) continue;

            var count = 0;
            try { count = effects.numProperties || 0; } catch (eEffectCountChoices) {}
            for (var e = 1; e <= count; e++) {
                var effect = null;
                try { effect = effects.property(e); } catch (eEffectChoice) {}
                if (!effect) continue;
                var effectName = "Effect " + e;
                try { effectName = String(effect.name || effectName); } catch (eEffectChoiceName) {}
                var details = getEffectDetails(effect);
                var detailText = details.keyframes + " keyframe" + (details.keyframes === 1 ? "" : "s");
                if (details.expressions > 0) {
                    detailText += ", " + details.expressions + " expression" +
                        (details.expressions === 1 ? "" : "s");
                }
                choices.push({
                    layer: layer,
                    effect: effect,
                    key: String(layer.index) + "::" + String(e),
                    label: String(layer.name || "Layer") + "  →  " + effectName + "  [" + detailText + "]"
                });
            }
        }
        return choices;
    }

    function getPresetOtherChoices(layers) {
        var choices = [];

        function getAnimatedDetails(group) {
            var details = { keyframes: 0, expressions: 0 };
            if (!group) return details;

            var isLeaf = false;
            try { isLeaf = (group.propertyType === PropertyType.PROPERTY); } catch (eLeafDetails) {}
            if (isLeaf) {
                try { details.keyframes = group.numKeys || 0; } catch (eKeyDetails) {}
                try {
                    if (group.expressionEnabled && String(group.expression || "") !== "") {
                        details.expressions = 1;
                    }
                } catch (eExpressionDetails) {}
                return details;
            }

            var count = 0;
            try { count = group.numProperties || 0; } catch (eCountDetails) {}
            for (var i = 1; i <= count; i++) {
                var child = null;
                try { child = group.property(i); } catch (eChildDetails) {}
                if (!child) continue;
                var childDetails = getAnimatedDetails(child);
                details.keyframes += childDetails.keyframes;
                details.expressions += childDetails.expressions;
            }
            return details;
        }

        function shouldCaptureCompleteGroup(group) {
            var matchName = "";
            try { matchName = String(group.matchName || ""); } catch (eMatchName) {}

            // These groups contain structure that AE must recreate on the
            // destination layer. Saving only their keyed leaves loses that
            // structure, especially Text Animators and Range Selectors.
            return matchName === "ADBE Text Animator" ||
                matchName === "ADBE Mask Atom" ||
                matchName === "ADBE Root Vectors Group" ||
                matchName === "ADBE Layer Styles";
        }

        function addLayerProperties(layer, group, groupPath, propertyPath) {
            if (!group) return;
            var isLeaf = false;
            try { isLeaf = (group.propertyType === PropertyType.PROPERTY); } catch (eLeafOtherChoices) {}

            if (isLeaf) {
                var keyframes = 0;
                var hasExpression = false;
                try { keyframes = group.numKeys || 0; } catch (eOtherKeyCount) {}
                try {
                    hasExpression = !!group.expressionEnabled &&
                        String(group.expression || "") !== "";
                } catch (eOtherExpression) {}
                if (keyframes === 0 && !hasExpression) return;

                var detailText = keyframes + " keyframe" + (keyframes === 1 ? "" : "s");
                if (hasExpression) detailText += ", expression";
                choices.push({
                    layer: layer,
                    key: String(layer.index) + "::P:" + propertyPath,
                    label: String(layer.name || "Layer") + "  →  " + groupPath +
                        "  [" + detailText + "]"
                });
                return;
            }

            if (shouldCaptureCompleteGroup(group)) {
                var details = getAnimatedDetails(group);
                var detailText = "complete group";
                if (details.keyframes > 0) {
                    detailText += ", " + details.keyframes + " keyframe" +
                        (details.keyframes === 1 ? "" : "s");
                }
                if (details.expressions > 0) {
                    detailText += ", " + details.expressions + " expression" +
                        (details.expressions === 1 ? "" : "s");
                }
                choices.push({
                    layer: layer,
                    key: String(layer.index) + "::P:" + propertyPath,
                    label: String(layer.name || "Layer") + "  →  " + groupPath +
                        "  [" + detailText + "]",
                    wholeGroup: true
                });
                return;
            }

            var count = 0;
            try { count = group.numProperties || 0; } catch (eOtherCount) {}
            for (var i = 1; i <= count; i++) {
                var child = null;
                try { child = group.property(i); } catch (eOtherChild) {}
                if (!child) continue;
                var childName = "";
                try { childName = String(child.name || ("Property " + i)); } catch (eOtherName) {
                    childName = "Property " + i;
                }
                var nextGroupPath = groupPath ? groupPath + " > " + childName : childName;
                var nextPropertyPath = propertyPath ? propertyPath + "." + String(i) : String(i);
                addLayerProperties(layer, child, nextGroupPath, nextPropertyPath);
            }
        }

        for (var i = 0; i < (layers ? layers.length : 0); i++) {
            var layer = layers[i];
            for (var p = 1; p <= layer.numProperties; p++) {
                var group = null;
                try { group = layer.property(p); } catch (eTopOther) {}
                if (!group || group.matchName === "ADBE Effect Parade") continue;
                var topName = "";
                try { topName = String(group.name || ("Property Group " + p)); } catch (eTopName) {
                    topName = "Property Group " + p;
                }
                addLayerProperties(layer, group, topName, String(p));
            }
        }
        return choices;
    }

    function openPresetSelectionDialog(layers) {
        var choices = getPresetEffectChoices(layers);
        var otherChoices = getPresetOtherChoices(layers);
        var dlg = new Window("dialog", "Choose Preset Contents");
        dlg.orientation = "column";
        dlg.alignChildren = ["fill", "top"];
        dlg.spacing = 7;
        dlg.margins = 12;

        var info = dlg.add("statictext", undefined,
            "Choose what to include. Complete groups preserve Text Animators, selectors, keyframes, expressions, and interpolation.");
        info.alignment = ["fill", "top"];

        var effectsLabel = dlg.add("statictext", undefined, "Effects");
        effectsLabel.alignment = ["fill", "top"];
        var list = dlg.add("listbox", undefined, [], { multiselect: true });
        list.preferredSize = [500, Math.max(85, Math.min(210, 30 + choices.length * 20))];
        list.alignment = ["fill", "fill"];

        if (choices.length === 0) {
            list.add("item", "No effects found on the selected layer(s).");
            list.enabled = false;
        } else {
            for (var i = 0; i < choices.length; i++) {
                var row = list.add("item", choices[i].label);
                row._presetChoice = choices[i];
                row.selected = true;
            }
        }

        var otherLabel = dlg.add("statictext", undefined,
            "Transform, Text Animators, masks, shapes, and other animated properties");
        otherLabel.alignment = ["fill", "top"];
        var otherList = dlg.add("listbox", undefined, [], { multiselect: true });
        otherList.preferredSize = [500, Math.max(75, Math.min(210, 30 + otherChoices.length * 20))];
        otherList.alignment = ["fill", "fill"];
        if (otherChoices.length === 0) {
            otherList.add("item", "No keyframed or expression properties found.");
            otherList.enabled = false;
        } else {
            for (var oi = 0; oi < otherChoices.length; oi++) {
                var otherRow = otherList.add("item", otherChoices[oi].label);
                otherRow._presetOtherChoice = otherChoices[oi];
                otherRow.selected = true;
            }
        }

        var includeOtherCb = dlg.add("checkbox", undefined,
            "Include the selected Transform and other animated properties above");
        // Keep the original PRESET behavior by default. Users can turn this
        // off when they want an effects-only preset.
        includeOtherCb.value = true;

        var hint = dlg.add("statictext", undefined,
            choices.length > 0 ?
                "Complete Text Animator groups are saved so AE can recreate their selectors and animation on another compatible layer." :
                "Select Text Animators, Position, Opacity, or other animated properties from the second list.");
        hint.alignment = ["fill", "top"];

        var buttons = dlg.add("group");
        buttons.orientation = "row";
        buttons.alignment = ["right", "center"];
        var allBtn = buttons.add("button", undefined, "Select All");
        var noneBtn = buttons.add("button", undefined, "Select None");
        var saveBtn = buttons.add("button", undefined, "Save Preset", { name: "ok" });
        var cancelBtn = buttons.add("button", undefined, "Cancel", { name: "cancel" });

        allBtn.onClick = function () {
            for (var a = 0; a < list.items.length; a++) list.items[a].selected = true;
            for (var ao = 0; ao < otherList.items.length; ao++) otherList.items[ao].selected = true;
        };
        noneBtn.onClick = function () {
            for (var n = 0; n < list.items.length; n++) list.items[n].selected = false;
            for (var no = 0; no < otherList.items.length; no++) otherList.items[no].selected = false;
        };

        var result = null;
        saveBtn.onClick = function () {
            var selected = {};
            for (var s = 0; s < list.items.length; s++) {
                if (list.items[s].selected && list.items[s]._presetChoice) {
                    selected[list.items[s]._presetChoice.key] = true;
                }
            }
            var selectedOther = {};
            for (var so = 0; so < otherList.items.length; so++) {
                if (otherList.items[so].selected && otherList.items[so]._presetOtherChoice) {
                    selectedOther[otherList.items[so]._presetOtherChoice.key] = true;
                }
            }
            result = {
                effects: selected,
                others: selectedOther,
                includeOther: !!includeOtherCb.value
            };
            dlg.close(1);
        };
        cancelBtn.onClick = function () { dlg.close(0); };

        try { dlg.center(); } catch (eCenterPresetChoices) {}
        if (dlg.show() !== 1) return null;
        return result;
    }

    function selectPropertiesForSelectiveAnimationPreset(
        layer,
        selectedEffects,
        includeOther,
        selectedOther,
        selectionKeyLayerIndex
    ) {
        if (!layer) return 0;
        var selectedCount = 0;
        var selectionIndex = (selectionKeyLayerIndex !== undefined && selectionKeyLayerIndex !== null) ?
            selectionKeyLayerIndex : layer.index;

        function selectCompleteTree(group) {
            if (!group) return 0;
            var countSelected = 0;

            // Select both the effect/group itself and every child control.
            // Some effects with custom controls (including CC effects) are
            // not serialized completely when only the parent effect row is
            // selected by script.
            try {
                group.selected = true;
                countSelected++;
            } catch (eSelectTreeGroup) {}

            var isLeaf = false;
            try { isLeaf = (group.propertyType === PropertyType.PROPERTY); } catch (eTreeLeaf) {}
            if (isLeaf) return countSelected;

            var count = 0;
            try { count = group.numProperties || 0; } catch (eTreeCount) {}
            for (var i = 1; i <= count; i++) {
                var child = null;
                try { child = group.property(i); } catch (eTreeChild) {}
                if (!child) continue;
                countSelected += selectCompleteTree(child);
            }
            return countSelected;
        }

        function isCCJawsEffect(effect) {
            var identity = "";
            try {
                identity = (String(effect.name || "") + " " +
                    String(effect.matchName || "")).toLowerCase();
            } catch (eIdentity) {}
            return identity.indexOf("cc jaws") >= 0 ||
                identity.indexOf("ccjaws") >= 0;
        }

        function selectCCJawsWithoutStaticCenter(effect) {
            var countSelected = 0;
            var childCount = 0;
            try { childCount = effect.numProperties || 0; } catch (eChildCount) {}

            for (var i = 1; i <= childCount; i++) {
                var child = null;
                var childName = "";
                try { child = effect.property(i); } catch (eChild) {}
                if (!child) continue;
                try { childName = String(child.name || "").toLowerCase(); } catch (eChildName) {}

                if (childName === "center") {
                    var keyCount = 0;
                    var expressionText = "";
                    try { keyCount = child.numKeys || 0; } catch (eCenterKeys) {}
                    try { expressionText = String(child.expression || ""); } catch (eCenterExpression) {}

                    // Leave a static Center out of the .ffx. When AE creates
                    // CC Jaws on another layer, the plug-in then uses that
                    // layer's own default center instead of a saved absolute
                    // coordinate such as 720,540.
                    if (keyCount === 0 && expressionText === "") continue;
                }

                countSelected += selectCompleteTree(child);
            }
            return countSelected;
        }

        function selectKeyed(group, propertyPath) {
            if (!group) return;
            var isLeaf = false;
            try { isLeaf = (group.propertyType === PropertyType.PROPERTY); } catch (eLeafSelective) {}

            var choiceKey = String(selectionIndex) + "::P:" + propertyPath;
            if (!isLeaf && selectedOther && selectedOther[choiceKey]) {
                try {
                    group.selected = true;
                    selectedCount++;
                } catch (eGroupSelective) {}
                // Selecting the complete group tells AE to store its full
                // structure and every child value, keyframe, expression, and
                // interpolation setting.
                return;
            }

            if (isLeaf) {
                try {
                    var hasExpression = false;
                    try {
                        hasExpression = !!group.expressionEnabled &&
                            String(group.expression || "") !== "";
                    } catch (eExpressionSelective) {}
                    if ((group.canVaryOverTime || hasExpression) &&
                        ((group.numKeys !== undefined && group.numKeys > 0) || hasExpression) &&
                        selectedOther &&
                        selectedOther[choiceKey]) {
                        group.selected = true;
                        selectedCount++;
                    }
                } catch (eKeyedSelective) {}
                return;
            }
            var count = 0;
            try { count = group.numProperties || 0; } catch (eCountSelective) {}
            for (var i = 1; i <= count; i++) {
                try { selectKeyed(group.property(i), propertyPath + "." + String(i)); } catch (eChildSelective) {}
            }
        }

        var effects = null;
        try { effects = layer.property("ADBE Effect Parade"); } catch (eEffectsSelective) {}
        if (effects) {
            var effectCount = 0;
            try { effectCount = effects.numProperties || 0; } catch (eEffectCountSelective) {}
            for (var e = 1; e <= effectCount; e++) {
                var effect = null;
                try { effect = effects.property(e); } catch (eEffectSelective) {}
                if (!effect) continue;
                var key = String(selectionIndex) + "::" + String(e);
                if (selectedEffects && selectedEffects[key]) {
                    if (isCCJawsEffect(effect)) {
                        selectedCount += selectCCJawsWithoutStaticCenter(effect);
                    } else {
                        selectedCount += selectCompleteTree(effect);
                    }
                }
            }
        }

        if (includeOther) {
            try {
                for (var p = 1; p <= layer.numProperties; p++) {
                    var group = layer.property(p);
                    if (!group || group.matchName === "ADBE Effect Parade") continue;
                    selectKeyed(group, String(p));
                }
            } catch (eOtherSelective) {}
        }
        return selectedCount;
    }

    function trimTemporaryPresetLayerToVisibleSpan(layer) {
        if (!layer) return;

        var inTime = 0;
        var outTime = 0;
        var eps = 0.000001;
        var frameDuration = 1 / 30;
        try {
            inTime = layer.inPoint;
            outTime = layer.outPoint;
            if (layer.containingComp) frameDuration = layer.containingComp.frameDuration;
        } catch (eLayerSpan) {
            return;
        }
        var endSampleTime = Math.max(inTime, outTime - Math.max(frameDuration, eps));

        function trimGroup(group) {
            if (!group) return;
            var isLeaf = false;
            try { isLeaf = (group.propertyType === PropertyType.PROPERTY); } catch (eLeaf) {}

            if (isLeaf) {
                var keyCount = 0;
                try { keyCount = group.numKeys || 0; } catch (eKeyCount) {}
                if (keyCount < 1) return;

                // If every key belongs to a trimmed-away part, preserve the
                // value visible at this segment's in point as a static value.
                var valueAtIn = null;
                var valueAtEnd = null;
                var haveValueAtIn = false;
                var haveValueAtEnd = false;
                try {
                    valueAtIn = clonePropertyValue(group.valueAtTime(inTime, true));
                    haveValueAtIn = true;
                } catch (eValueAtIn) {}
                try {
                    valueAtEnd = clonePropertyValue(group.valueAtTime(endSampleTime, true));
                    haveValueAtEnd = true;
                } catch (eValueAtEnd) {}

                var kept = 0;
                var hadBefore = false;
                var hadAfter = false;
                var hasKeyAtIn = false;
                var hasKeyAtEnd = false;
                for (var k = keyCount; k >= 1; k--) {
                    var keyTime = 0;
                    try { keyTime = group.keyTime(k); } catch (eKeyTime) { continue; }

                    // A layer is visible from inPoint up to, but not including,
                    // outPoint. Keys in earlier/later split pieces must not be
                    // written into this segment's preset.
                    if (keyTime < (inTime - eps) || keyTime >= (outTime - eps)) {
                        if (keyTime < (inTime - eps)) hadBefore = true;
                        else hadAfter = true;
                        try { group.removeKey(k); } catch (eRemoveOutsideKey) {}
                    } else {
                        kept++;
                        if (Math.abs(keyTime - inTime) <= eps) hasKeyAtIn = true;
                        if (Math.abs(keyTime - endSampleTime) <= eps) hasKeyAtEnd = true;
                    }
                }

                if (kept === 0 && haveValueAtIn) {
                    try { group.setValue(valueAtIn); } catch (eRestoreVisibleValue) {}
                    if (hadBefore && hadAfter && haveValueAtEnd &&
                        endSampleTime > (inTime + eps)) {
                        try {
                            group.setValueAtTime(inTime, valueAtIn);
                            group.setValueAtTime(endSampleTime, valueAtEnd);
                        } catch (eCreateBoundaryPair) {}
                    }
                } else {
                    // Preserve the visible value where the cut begins/ends,
                    // while still excluding every key from adjacent pieces.
                    if (hadBefore && !hasKeyAtIn && haveValueAtIn) {
                        try { group.setValueAtTime(inTime, valueAtIn); } catch (eCreateInBoundary) {}
                    }
                    if (hadAfter && !hasKeyAtEnd && haveValueAtEnd &&
                        endSampleTime > (inTime + eps)) {
                        try { group.setValueAtTime(endSampleTime, valueAtEnd); } catch (eCreateOutBoundary) {}
                    }
                }
                return;
            }

            var count = 0;
            try { count = group.numProperties || 0; } catch (eGroupCount) {}
            for (var i = 1; i <= count; i++) {
                var child = null;
                try { child = group.property(i); } catch (eChild) {}
                if (child) trimGroup(child);
            }
        }

        trimGroup(layer);
    }

    function saveSelectedLayersAsAnimationPreset(presetChoice) {
        var comp = getActiveComp();
        if (!comp) return;

        var layers = getSelectedLayers(comp);
        if (!layers) return;
        var originalCompTime = comp.time;

        if (!presetChoice) presetChoice = openPresetSelectionDialog(layers);
        if (!presetChoice) return;

        var savedPropertySelections = [];
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            var selectedProps = [];
            try {
                selectedProps = snapshotLayerArray(layer.selectedProperties);
            } catch (eSelectedProps) {}
            savedPropertySelections.push({
                layer: layer,
                properties: selectedProps,
                selectionKeyIndex: layer.index
            });
        }

        var selectedCount = 0;
        var temporaryPresetLayers = [];
        try {
            for (var j = 0; j < layers.length; j++) {
                clearPresetPropertySelection(layers[j]);
                try { layers[j].selected = false; } catch (eDeselectSourceLayer) {}

                // Work on an invisible-to-the-user temporary duplicate. This
                // lets us discard keyframes from the previous/next split
                // pieces without changing the real source layer.
                var temporaryLayer = null;
                try { temporaryLayer = layers[j].duplicate(); } catch (eDuplicatePresetLayer) {}
                if (!temporaryLayer) {
                    throw new Error("Could not create a temporary preset copy of " + layers[j].name + ".");
                }
                temporaryPresetLayers.push(temporaryLayer);
                trimTemporaryPresetLayerToVisibleSpan(temporaryLayer);
                clearPresetPropertySelection(temporaryLayer);
                try { temporaryLayer.selected = true; } catch (eSelectTemporaryLayer) {}

                selectedCount += selectPropertiesForSelectiveAnimationPreset(
                    temporaryLayer,
                    presetChoice.effects,
                    presetChoice.includeOther,
                    presetChoice.others,
                    savedPropertySelections[j].selectionKeyIndex
                );
            }

            if (selectedCount === 0) {
                alert("Select a layer with effects or keyframed properties first.");
                return;
            }

            var commandNames = [
                "Save Animation Preset...",
                "Save Animation Preset…",
                "Save Animation Preset"
            ];
            var commandId = 0;
            for (var c = 0; c < commandNames.length; c++) {
                try { commandId = app.findMenuCommandId(commandNames[c]); } catch (eFindPreset) { commandId = 0; }
                if (commandId) break;
            }

            if (!commandId) {
                alert("After Effects could not expose Save Animation Preset.");
                return;
            }

            // Native .ffx files store keyframe timing relative to the current
            // playhead. Save from the source layer's in point so applying the
            // preset at another layer's in point reproduces the same timing
            // instead of shifting CC Jaws or dropping keys before the layer.
            var presetAnchorTime = originalCompTime;
            try {
                presetAnchorTime = temporaryPresetLayers[0].inPoint;
                for (var ai = 1; ai < temporaryPresetLayers.length; ai++) {
                    if (temporaryPresetLayers[ai].inPoint < presetAnchorTime) {
                        presetAnchorTime = temporaryPresetLayers[ai].inPoint;
                    }
                }
            } catch (ePresetAnchor) {}
            setCompTimeSafe(comp, presetAnchorTime);

            app.executeCommand(commandId);
        } catch (eSavePreset) {
            alert("Preset export failed: " + eSavePreset.toString());
        } finally {
            try { comp.time = originalCompTime; } catch (eRestorePresetTime) {}

            for (var t = temporaryPresetLayers.length - 1; t >= 0; t--) {
                try { temporaryPresetLayers[t].remove(); } catch (eRemoveTemporaryPresetLayer) {}
            }

            // Restore the user's original property selection after the native
            // Save Animation Preset dialog closes or is cancelled.
            for (var r = 0; r < savedPropertySelections.length; r++) {
                var restoreLayer = savedPropertySelections[r].layer;
                try { restoreLayer.selected = true; } catch (eRestoreLayerSelection) {}
                try { clearPresetPropertySelection(restoreLayer); } catch (eRestoreClear) {}
                var restoreProps = savedPropertySelections[r].properties || [];
                for (var p = 0; p < restoreProps.length; p++) {
                    try { restoreProps[p].selected = true; } catch (eRestoreProp) {}
                }
            }
        }
    }

    function snapshotLayerArray(layersCollection) {
        var out = [];
        if (!layersCollection || layersCollection.length === undefined) return out;
        for (var i = 0; i < layersCollection.length; i++) {
            try {
                if (layersCollection[i]) out.push(layersCollection[i]);
            } catch (eSnap) {}
        }
        return out;
    }

    function collectKeyedProperties(group, outArr) {
        if (!group) return;
        var isLeaf = false;
        try {
            isLeaf = (group.propertyType === PropertyType.PROPERTY);
        } catch (e) {}

        if (isLeaf) {
            try {
                if (group.canVaryOverTime && group.numKeys !== undefined && group.numKeys > 0) {
                    outArr.push(group);
                }
            } catch (e2) {}
            return;
        }

        var n = 0;
        try { n = group.numProperties || 0; } catch (e3) { n = 0; }
        for (var i = 1; i <= n; i++) {
            collectKeyedProperties(group.property(i), outArr);
        }
    }

    function getTargetPropertiesForLayer(layer) {
        var props = [];
        try {
            if (layer.selectedProperties && layer.selectedProperties.length > 0) {
                for (var i = 0; i < layer.selectedProperties.length; i++) {
                    var p = layer.selectedProperties[i];
                    try {
                        if (p && p.canVaryOverTime) props.push(p);
                    } catch (e) {}
                }
            }
        } catch (e2) {}

        // If no explicit properties are selected, use all keyed properties on the layer.
        if (props.length === 0) {
            collectKeyedProperties(layer, props);
        }
        return props;
    }

    function pushUniqueProperty(arr, prop) {
        if (!prop) return;
        for (var i = 0; i < arr.length; i++) {
            if (arr[i] === prop) return;
        }
        arr.push(prop);
    }

    function collectAnimatableLeafProperties(group, outArr) {
        if (!group) return;

        var isLeaf = false;
        try {
            isLeaf = (group.propertyType === PropertyType.PROPERTY);
        } catch (e) {}

        if (isLeaf) {
            try {
                if (group.canVaryOverTime && group.numKeys !== undefined) {
                    pushUniqueProperty(outArr, group);
                }
            } catch (e2) {}
            return;
        }

        var n = 0;
        try { n = group.numProperties || 0; } catch (e3) { n = 0; }
        for (var i = 1; i <= n; i++) {
            collectAnimatableLeafProperties(group.property(i), outArr);
        }
    }

    function getEaseTargetPropertiesForLayer(layer) {
        var props = [];

        try {
            if (layer.selectedProperties && layer.selectedProperties.length > 0) {
                for (var i = 0; i < layer.selectedProperties.length; i++) {
                    collectAnimatableLeafProperties(layer.selectedProperties[i], props);
                }
            }
        } catch (eSel) {}

        if (props.length === 0) {
            collectKeyedProperties(layer, props);
            var selectedKeyProps = [];
            for (var p = 0; p < props.length; p++) {
                try {
                    if (props[p].selectedKeys && props[p].selectedKeys.length > 0) {
                        selectedKeyProps.push(props[p]);
                    }
                } catch (eKeys) {}
            }
            if (selectedKeyProps.length > 0) return selectedKeyProps;
            return props;
        }

        return props;
    }

    function cloneSimpleArray(arr) {
        if (!arr || !(arr instanceof Array)) return arr;
        var out = [];
        for (var i = 0; i < arr.length; i++) out.push(arr[i]);
        return out;
    }

    function cloneKeyframeEaseArray(easeArr) {
        if (!easeArr || !(easeArr instanceof Array)) return easeArr;
        var out = [];
        for (var i = 0; i < easeArr.length; i++) {
            var e = easeArr[i];
            try {
                out.push(new KeyframeEase(e.speed, e.influence));
            } catch (eClone) {
                out.push(e);
            }
        }
        return out;
    }

    function scaleKeyframeEaseSpeedArray(easeArr, speedScale) {
        if (!easeArr || !(easeArr instanceof Array)) return easeArr;
        if (!(speedScale > 0)) return cloneKeyframeEaseArray(easeArr);

        var out = [];
        for (var i = 0; i < easeArr.length; i++) {
            var e = easeArr[i];
            try {
                out.push(new KeyframeEase(e.speed * speedScale, e.influence));
            } catch (eScale) {
                out.push(e);
            }
        }
        return out;
    }

    function clonePropertyValue(value) {
        if (value === null || value === undefined) return value;

        var t = typeof value;
        if (t === "number" || t === "string" || t === "boolean") return value;

        try {
            if (value instanceof Array) {
                var arr = [];
                for (var i = 0; i < value.length; i++) arr.push(clonePropertyValue(value[i]));
                return arr;
            }
        } catch (eArr) {}

        try {
            if (typeof Shape !== "undefined" && value instanceof Shape) {
                var s = new Shape();
                s.closed = value.closed;
                s.vertices = cloneSimpleArray(value.vertices);
                s.inTangents = cloneSimpleArray(value.inTangents);
                s.outTangents = cloneSimpleArray(value.outTangents);
                return s;
            }
        } catch (eShape) {}

        // TextDocument/MarkerValue and other AE value objects are kept as-is.
        // They are generally stable when reassigned immediately after capture.
        return value;
    }

    function stretchPropertyKeysToLayerBounds(layer, prop, options) {
        if (!prop || !prop.canVaryOverTime || prop.numKeys === undefined) return false;

        options = options || {};
        var forceSelectedOnly = (options.selectedOnly !== false);
        var includeKeyIndices = options.includeKeyIndices;
        var mapFromStart = options.mapFromStart;
        var mapFromEnd = options.mapFromEnd;
        var rangeStart = options.rangeStart;
        var rangeEnd = options.rangeEnd;
        var hasExplicitRange = (typeof rangeStart === "number" && typeof rangeEnd === "number" && rangeEnd > rangeStart);

        var newStart = layer.inPoint;
        var newEnd = layer.outPoint;
        if (newEnd <= newStart) return false;

        var keyCount = prop.numKeys;
        var i;

        if (keyCount === 0) {
            return false;
        }

        var selectedKeyIndices = [];
        try {
            if (prop.selectedKeys && prop.selectedKeys.length > 0) {
                for (i = 0; i < prop.selectedKeys.length; i++) {
                    selectedKeyIndices.push(prop.selectedKeys[i]);
                }
            }
        } catch (eSelKeys) {}

        var stretchIndices = [];
        if (includeKeyIndices && includeKeyIndices.length !== undefined && includeKeyIndices.length > 0) {
            var seenIdx = {};
            for (i = 0; i < includeKeyIndices.length; i++) {
                var idx = parseInt(includeKeyIndices[i], 10);
                if (!(idx >= 1 && idx <= keyCount)) continue;
                if (seenIdx[idx]) continue;
                seenIdx[idx] = true;
                stretchIndices.push(idx);
            }
            stretchIndices.sort(function (a, b) { return a - b; });
        } else if (hasExplicitRange) {
            var rangeEps = 0.000001;
            for (i = 1; i <= keyCount; i++) {
                var kt = 0;
                try { kt = prop.keyTime(i); } catch (eKtRange) { continue; }
                if (kt >= (rangeStart - rangeEps) && kt <= (rangeEnd + rangeEps)) {
                    stretchIndices.push(i);
                }
            }
        } else if (options.visibleOnly) {
            var epsV = 0.000001;
            for (i = 1; i <= keyCount; i++) {
                var ktV = 0;
                try { ktV = prop.keyTime(i); } catch (eV) { continue; }
                if (ktV >= layer.inPoint - epsV && ktV <= layer.outPoint + epsV) stretchIndices.push(i);
            }
            if (stretchIndices.length < 2) return false;
        } else if (forceSelectedOnly) {
            for (i = 0; i < selectedKeyIndices.length; i++) stretchIndices.push(selectedKeyIndices[i]);
        } else {
            for (i = 1; i <= keyCount; i++) stretchIndices.push(i);
        }

        if (stretchIndices.length < 1) return false;

        var isSpatial = false;
        try {
            var pvt = prop.propertyValueType;
            isSpatial = (pvt === PropertyValueType.TwoD_SPATIAL || pvt === PropertyValueType.ThreeD_SPATIAL);
        } catch (ePvt) {}

        var keyData = [];
        for (i = 1; i <= keyCount; i++) {
            var kd = {
                time: 0,
                value: null,
                inInterp: null,
                outInterp: null,
                inEase: null,
                outEase: null,
                hadTemporalEase: false,
                temporalContinuous: null,
                temporalAutoBezier: null,
                spatialInTangent: null,
                spatialOutTangent: null,
                spatialContinuous: null,
                spatialAutoBezier: null,
                roving: null
            };

            try { kd.time = prop.keyTime(i); } catch (eKt) {}
            try { kd.value = clonePropertyValue(prop.keyValue(i)); } catch (eKv) {}
            try { kd.inInterp = prop.keyInInterpolationType(i); } catch (eKi) {}
            try { kd.outInterp = prop.keyOutInterpolationType(i); } catch (eKo) {}
            try { kd.inEase = cloneKeyframeEaseArray(prop.keyInTemporalEase(i)); } catch (eKeIn) {}
            try { kd.outEase = cloneKeyframeEaseArray(prop.keyOutTemporalEase(i)); } catch (eKeOut) {}
            try { kd.hadTemporalEase = isKeyTemporallyEased(prop, i); } catch (eHadEase) { kd.hadTemporalEase = false; }
            try { kd.temporalContinuous = prop.keyTemporalContinuous(i); } catch (eTc) {}
            try { kd.temporalAutoBezier = prop.keyTemporalAutoBezier(i); } catch (eTab) {}

            if (isSpatial) {
                try { kd.spatialInTangent = cloneSimpleArray(prop.keyInSpatialTangent(i)); } catch (eSit) {}
                try { kd.spatialOutTangent = cloneSimpleArray(prop.keyOutSpatialTangent(i)); } catch (eSot) {}
                try { kd.spatialContinuous = prop.keySpatialContinuous(i); } catch (eSc) {}
                try { kd.spatialAutoBezier = prop.keySpatialAutoBezier(i); } catch (eSab) {}
                try {
                    if (i > 1 && i < keyCount) kd.roving = prop.keyRoving(i);
                } catch (eRov) {}
            }

            keyData.push(kd);
        }

        var oldTimesByIndex = [];
        for (i = 0; i < keyData.length; i++) oldTimesByIndex.push(keyData[i].time);

        var stretchOldTimes = [];
        for (i = 0; i < stretchIndices.length; i++) {
            stretchOldTimes.push(keyData[stretchIndices[i] - 1].time);
        }

        var oldStart = stretchOldTimes[0];
        var oldEnd = stretchOldTimes[stretchOldTimes.length - 1];
        if (typeof mapFromStart === "number" && typeof mapFromEnd === "number" && mapFromEnd > mapFromStart) {
            oldStart = mapFromStart;
            oldEnd = mapFromEnd;
        }
        var oldSpan = oldEnd - oldStart;
        var newSpan = newEnd - newStart;
        var speedScale = 1;
        if (Math.abs(newSpan) > 0.000001) {
            speedScale = Math.abs(oldSpan / newSpan);
        }

        var newTimesByIndex = [];
        for (i = 0; i < oldTimesByIndex.length; i++) newTimesByIndex.push(oldTimesByIndex[i]);

        var stretchedTimes = [];
        if (Math.abs(oldSpan) < 0.000001) {
            for (i = 0; i < stretchOldTimes.length; i++) {
                if (i === 0) stretchedTimes.push(newStart);
                else if (i === stretchOldTimes.length - 1) stretchedTimes.push(newEnd);
                else stretchedTimes.push(newStart + (newSpan * i / Math.max(1, (stretchOldTimes.length - 1))));
            }
        } else {
            for (i = 0; i < stretchOldTimes.length; i++) {
                var norm = (stretchOldTimes[i] - oldStart) / oldSpan;
                stretchedTimes.push(newStart + norm * newSpan);
            }
            if (!(typeof mapFromStart === "number" && typeof mapFromEnd === "number" && mapFromEnd > mapFromStart)) {
                stretchedTimes[0] = newStart;
                stretchedTimes[stretchedTimes.length - 1] = newEnd;
            }
        }

        for (i = 0; i < stretchIndices.length; i++) {
            newTimesByIndex[stretchIndices[i] - 1] = stretchedTimes[i];
        }

        var packets = [];
        for (i = 0; i < keyData.length; i++) {
            packets.push({
                oldIndex: i + 1,
                newTime: newTimesByIndex[i],
                data: keyData[i],
                wasSelected: false,
                wasMoved: false
            });
        }

        for (i = 0; i < selectedKeyIndices.length; i++) {
            var selIdx = selectedKeyIndices[i];
            if (selIdx >= 1 && selIdx <= packets.length) {
                packets[selIdx - 1].wasSelected = true;
            }
        }

        for (i = 0; i < stretchIndices.length; i++) {
            var movedIdx = stretchIndices[i];
            if (movedIdx >= 1 && movedIdx <= packets.length) {
                packets[movedIdx - 1].wasMoved = true;
            }
        }

        packets.sort(function (a, b) {
            var epsSort = 0.0000000001;
            if (a.newTime < b.newTime - epsSort) return -1;
            if (a.newTime > b.newTime + epsSort) return 1;
            return a.oldIndex - b.oldIndex;
        });

        // Guard against equal/reversed times after sorting.
        var minStep = Math.max(0.0000001, (layer.containingComp ? layer.containingComp.frameDuration : 1 / 30) / 1000);
        for (i = 1; i < packets.length; i++) {
            if (packets[i].newTime <= packets[i - 1].newTime) {
                packets[i].newTime = packets[i - 1].newTime + minStep;
            }
        }

        for (i = keyCount; i >= 1; i--) {
            prop.removeKey(i);
        }

        for (i = 0; i < packets.length; i++) {
            prop.setValueAtTime(packets[i].newTime, packets[i].data.value);
        }

        for (i = 1; i <= prop.numKeys; i++) {
            try {
                if (packets[i - 1].data.inInterp !== null && packets[i - 1].data.outInterp !== null) {
                    prop.setInterpolationTypeAtKey(i, packets[i - 1].data.inInterp, packets[i - 1].data.outInterp);
                }
            } catch (e5) {}

            try {
                if (packets[i - 1].data.hadTemporalEase && packets[i - 1].data.inEase !== null && packets[i - 1].data.outEase !== null) {
                    var inEaseToSet = packets[i - 1].data.inEase;
                    var outEaseToSet = packets[i - 1].data.outEase;

                    // Keep value-graph shape under retime (Alt-drag-like behavior).
                    // Temporal ease speed is in units/sec, so it must scale with time stretch.
                    if (packets[i - 1].wasMoved) {
                        inEaseToSet = scaleKeyframeEaseSpeedArray(inEaseToSet, speedScale);
                        outEaseToSet = scaleKeyframeEaseSpeedArray(outEaseToSet, speedScale);
                    }

                    prop.setTemporalEaseAtKey(i, inEaseToSet, outEaseToSet);
                }
            } catch (e6) {}

            try {
                if (packets[i - 1].data.temporalContinuous !== null) {
                    prop.setTemporalContinuousAtKey(i, packets[i - 1].data.temporalContinuous);
                }
            } catch (e7) {}

            try {
                if (packets[i - 1].data.temporalAutoBezier !== null) {
                    prop.setTemporalAutoBezierAtKey(i, packets[i - 1].data.temporalAutoBezier);
                }
            } catch (e8) {}

            if (isSpatial) {
                try {
                    if (packets[i - 1].data.spatialInTangent !== null && packets[i - 1].data.spatialOutTangent !== null) {
                        prop.setSpatialTangentsAtKey(i, packets[i - 1].data.spatialInTangent, packets[i - 1].data.spatialOutTangent);
                    }
                } catch (e9) {}

                try {
                    if (packets[i - 1].data.spatialContinuous !== null) {
                        prop.setSpatialContinuousAtKey(i, packets[i - 1].data.spatialContinuous);
                    }
                } catch (e10) {}

                try {
                    if (packets[i - 1].data.spatialAutoBezier !== null) {
                        prop.setSpatialAutoBezierAtKey(i, packets[i - 1].data.spatialAutoBezier);
                    }
                } catch (e11) {}

                try {
                    if (i > 1 && i < prop.numKeys && packets[i - 1].data.roving !== null) {
                        prop.setRovingAtKey(i, packets[i - 1].data.roving);
                    }
                } catch (e12) {}
            }

            try {
                if (packets[i - 1].wasSelected) prop.setSelectedAtKey(i, true);
            } catch (eSelRestore) {}
        }

        return true;
    }

    function isKeyTemporallyEased(prop, keyIndex) {
        if (!prop || keyIndex < 1 || prop.numKeys === undefined || keyIndex > prop.numKeys) return false;
        try {
            var inInterp = prop.keyInInterpolationType(keyIndex);
            var outInterp = prop.keyOutInterpolationType(keyIndex);
            if (inInterp === KeyframeInterpolationType.BEZIER || outInterp === KeyframeInterpolationType.BEZIER) return true;
        } catch (eInterp) {}

        try { if (prop.keyTemporalAutoBezier(keyIndex)) return true; } catch (eAuto) {}
        try { if (prop.keyTemporalContinuous(keyIndex)) return true; } catch (eCont) {}
        return false;
    }

    function collectEasedKeyIndices(prop, rangeStart, rangeEnd) {
        var out = [];
        if (!prop || prop.numKeys === undefined || prop.numKeys < 1) return out;

        var useRange = (typeof rangeStart === "number" && typeof rangeEnd === "number" && rangeEnd >= rangeStart);
        var eps = 0.000001;

        for (var i = 1; i <= prop.numKeys; i++) {
            var t = 0;
            try { t = prop.keyTime(i); } catch (eTime) { continue; }
            if (useRange && (t < (rangeStart - eps) || t > (rangeEnd + eps))) continue;
            if (isKeyTemporallyEased(prop, i)) out.push(i);
        }
        return out;
    }

    function collectSelectedKeyTimesFromProperties(props) {
        var times = [];
        if (!props || props.length === 0) return times;

        for (var p = 0; p < props.length; p++) {
            var prop = props[p];
            if (!prop || prop.numKeys === undefined) continue;
            try {
                if (!prop.selectedKeys || prop.selectedKeys.length === 0) continue;
            } catch (eSel) {
                continue;
            }

            try {
                for (var k = 0; k < prop.selectedKeys.length; k++) {
                    times.push(prop.keyTime(prop.selectedKeys[k]));
                }
            } catch (eTimes) {}
        }

        return times;
    }

    function getTemporalEaseDimension(prop) {
        try {
            var pvt = prop.propertyValueType;
            if (pvt === PropertyValueType.TwoD_SPATIAL || pvt === PropertyValueType.ThreeD_SPATIAL) {
                // Spatial properties (e.g. Position path) use a single temporal ease stream.
                return 1;
            }
        } catch (ePvt) {}

        try {
            var v = prop.value;
            if (v !== null && v !== undefined && v.length !== undefined && typeof v !== "string") {
                return Math.max(1, v.length);
            }
        } catch (eVal) {}
        return 1;
    }

    function buildEaseArray(dim, speed, influence) {
        var arr = [];
        for (var i = 0; i < dim; i++) arr.push(new KeyframeEase(speed, influence));
        return arr;
    }

    function applyEaseToProperty(prop, inInfluence, outInfluence, selectedOnly) {
        if (!prop || !prop.canVaryOverTime || prop.numKeys === undefined || prop.numKeys < 1) return 0;

        var dim = getTemporalEaseDimension(prop);
        var inEase = buildEaseArray(dim, 0, inInfluence);
        var outEase = buildEaseArray(dim, 0, outInfluence);

        var keys = [];
        if (selectedOnly) {
            try {
                if (prop.selectedKeys && prop.selectedKeys.length > 0) {
                    for (var s = 0; s < prop.selectedKeys.length; s++) keys.push(prop.selectedKeys[s]);
                }
            } catch (e) {}

            // Strict mode: do not ease all keys when nothing is selected.
            if (keys.length === 0) return 0;
        }
        if (keys.length === 0) {
            for (var k = 1; k <= prop.numKeys; k++) keys.push(k);
        }

        var changed = 0;
        for (var i = 0; i < keys.length; i++) {
            var keyIndex = keys[i];
            try {
                prop.setInterpolationTypeAtKey(keyIndex, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
            } catch (eSetItp) {}

            try {
                prop.setTemporalEaseAtKey(keyIndex, inEase, outEase);
                changed++;
            } catch (e2) {}
        }
        return changed;
    }

    function normalizePrecompSourceAndBounds(precompLayer, desiredIn, desiredOut) {
        if (!precompLayer || !precompLayer.source || !(precompLayer.source instanceof CompItem)) return;
        var srcComp = precompLayer.source;
        if (srcComp.numLayers < 1) return;

        var i;
        var shift = desiredIn;
        var desiredDur = Math.max(srcComp.frameDuration, desiredOut - desiredIn);
        var dur = desiredDur;

        for (i = 1; i <= srcComp.numLayers; i++) {
            var l = srcComp.layer(i);
            l.startTime -= shift;
        }

        srcComp.displayStartTime = 0;
        // AE validates work area against current comp duration, so duration must be set first.
        try {
            srcComp.duration = dur;
        } catch (eDur) {
            // Fallback to existing duration if AE rejects requested duration.
            try { dur = Math.max(srcComp.frameDuration, srcComp.duration); } catch (eDur2) { dur = Math.max(srcComp.frameDuration, 0.001); }
        }

        srcComp.workAreaStart = 0;
        srcComp.workAreaDuration = Math.max(srcComp.frameDuration, Math.min(dur, srcComp.duration));

        // Keep the combined precomp layer aligned to the selected layers span.
        // Using an absolute start time here avoids occasional placement at comp start.
        try { precompLayer.startTime = desiredIn; } catch (eSetStart) {}
        precompLayer.inPoint = desiredIn;
        precompLayer.outPoint = desiredOut;
    }

    function setCompTimeSafe(comp, targetTime) {
        if (!comp) return targetTime;

        var minT = 0;
        var maxT = 0;
        var dur = 0;
        var frameDur = 1 / 30;

        try { minT = comp.displayStartTime; } catch (eMin) { minT = 0; }
        try { dur = Math.max(0, comp.duration); } catch (eDur) { dur = 0; }
        try { frameDur = Math.max(1 / 120, comp.frameDuration); } catch (eFd) { frameDur = 1 / 30; }

        maxT = minT + Math.max(frameDur, dur);

        var t = targetTime;
        if (t < minT) t = minT;
        if (t > maxT) t = maxT;

        try {
            comp.time = t;
            return t;
        } catch (eSet) {
            try {
                comp.time = minT;
                return minT;
            } catch (eFallback) {
                return targetTime;
            }
        }
    }

    function getSmartReferenceLayer(comp) {
        if (!ScriptUI.environment.keyboardState.shiftKey) return null;
        if (!comp || !comp.selectedLayers || comp.selectedLayers.length === 0) return null;
        var ref = comp.selectedLayers[0];
        for (var i = 1; i < comp.selectedLayers.length; i++) {
            if (comp.selectedLayers[i].index < ref.index) ref = comp.selectedLayers[i];
        }
        return ref;
    }

    function getLayerPixelSize(refLayer, comp) {
        var w = comp.width;
        var h = comp.height;

        try {
            if (refLayer.source && refLayer.source.width && refLayer.source.height) {
                w = refLayer.source.width;
                h = refLayer.source.height;
            } else if (refLayer.sourceRectAtTime) {
                var r = refLayer.sourceRectAtTime(comp.time, false);
                if (r && r.width > 0 && r.height > 0) {
                    w = r.width;
                    h = r.height;
                }
            }
        } catch (e) {}

        try {
            var s = refLayer.property("ADBE Transform Group").property("ADBE Scale").value;
            w = w * Math.abs(s[0] / 100.0);
            h = h * Math.abs(s[1] / 100.0);
        } catch (e2) {}

        w = Math.max(4, Math.round(w));
        h = Math.max(4, Math.round(h));
        return { width: w, height: h };
    }

    function applySmartInsert(newLayer, refLayer) {
        if (!newLayer || !refLayer) return;

        try { newLayer.moveBefore(refLayer); } catch (e) {}
        try {
            newLayer.startTime = refLayer.startTime;
            newLayer.inPoint = refLayer.inPoint;
            newLayer.outPoint = refLayer.outPoint;
        } catch (e2) {}

        try {
            var refPos = refLayer.property("ADBE Transform Group").property("ADBE Position").value;
            newLayer.property("ADBE Transform Group").property("ADBE Position").setValue(refPos);
        } catch (e3) {}
    }

    function applyReferenceTiming(newLayer, refLayer) {
        if (!newLayer || !refLayer) return;
        try { newLayer.moveBefore(refLayer); } catch (eMove) {}
        try {
            newLayer.startTime = refLayer.startTime;
            newLayer.inPoint = refLayer.inPoint;
            newLayer.outPoint = refLayer.outPoint;
        } catch (eTiming) {}
    }

    function normalizeLayerToCompFrame(layer, comp) {
        if (!layer || !comp) return;
        var sourceW = comp.width;
        var sourceH = comp.height;
        try {
            if (layer.source) {
                layer.source.width = comp.width;
                layer.source.height = comp.height;
                layer.source.pixelAspect = comp.pixelAspect;
                sourceW = Number(layer.source.width) || comp.width;
                sourceH = Number(layer.source.height) || comp.height;
            }
        } catch (eSourceSize) {}
        try {
            var tr = layer.property("ADBE Transform Group");
            tr.property("ADBE Anchor Point").setValue([sourceW / 2, sourceH / 2]);
            tr.property("ADBE Position").setValue([comp.width / 2, comp.height / 2]);
            tr.property("ADBE Scale").setValue([
                (comp.width / Math.max(1, sourceW)) * 100,
                (comp.height / Math.max(1, sourceH)) * 100
            ]);
        } catch (eTransform) {}
    }

    function createNativeSolidThroughAfterEffects(comp) {
        if (!comp) return null;

        var beforeLayers = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            try { beforeLayers.push(comp.layer(i)); } catch (eBeforeLayer) {}
        }
        var beforeProjectItems = [];
        try {
            for (var pi = 1; pi <= app.project.numItems; pi++) {
                beforeProjectItems.push(app.project.item(pi));
            }
        } catch (eBeforeProjectItems) {}

        var commandId = 0;
        var commandNames = [
            "New Solid...",
            "New Solid\u2026",
            "Solid...",
            "Solid\u2026"
        ];
        for (var c = 0; c < commandNames.length; c++) {
            try { commandId = app.findMenuCommandId(commandNames[c]); } catch (eFindSolidCommand) {}
            if (commandId > 0) break;
        }
        if (commandId <= 0) commandId = 2004;
        if (commandId <= 0) return null;

        // A ScriptUI panel owns focus when its button is clicked. Put focus
        // back on the active composition so AE's native command inserts a
        // layer instead of creating only a Solid footage item in Project.
        try { comp.openInViewer(); } catch (eOpenCompViewer) {}
        app.executeCommand(commandId);

        for (var li = 1; li <= comp.numLayers; li++) {
            var candidate = null;
            try { candidate = comp.layer(li); } catch (eCandidate) {}
            if (!candidate) continue;

            var existed = false;
            for (var bi = 0; bi < beforeLayers.length; bi++) {
                if (candidate === beforeLayers[bi]) {
                    existed = true;
                    break;
                }
            }
            if (!existed) return candidate;
        }

        // Fallback for AE builds/workspaces that still create only the Solid
        // source in the Project panel: add that new native source directly to
        // the intended composition.
        var newSolidItem = null;
        try {
            for (var ni = 1; ni <= app.project.numItems; ni++) {
                var projectCandidate = app.project.item(ni);
                var existedBefore = false;
                for (var oi = 0; oi < beforeProjectItems.length; oi++) {
                    if (projectCandidate === beforeProjectItems[oi]) {
                        existedBefore = true;
                        break;
                    }
                }
                if (existedBefore) continue;

                try {
                    if (projectCandidate.mainSource &&
                        projectCandidate.mainSource.color !== undefined) {
                        newSolidItem = projectCandidate;
                        break;
                    }
                } catch (eSolidItemCheck) {}
            }
        } catch (eFindNewSolidItem) {}

        if (newSolidItem) {
            try {
                var addedLayer = comp.layers.add(newSolidItem);
                try {
                    addedLayer.startTime = 0;
                    addedLayer.inPoint = 0;
                    addedLayer.outPoint = comp.duration;
                } catch (eAddedLayerTiming) {}
                return addedLayer;
            } catch (eAddSolidItemToComp) {}
        }
        return null;
    }

    var MP3_SETTINGS_SECTION = "VideoToAudio";
    var MP3_SETTINGS_KEY_FFMPEG_PATH = "ffmpegPath";
    var MP3_HARD_LINKED_FFMPEG_PATH = "C:\\Users\\LOQ\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-8.0-full_build\\bin\\ffmpeg.exe";
    var mp3FfmpegPathCache = "";

    function trimString(s) {
        return String(s).replace(/^\s+|\s+$/g, "");
    }

    function verifyFFmpegBinary(ffmpegPath) {
        if (!ffmpegPath || trimString(ffmpegPath) === "") return false;
        var f = new File(ffmpegPath);
        if (!f.exists) return false;
        return /ffmpeg\.exe$/i.test(f.fsName);
    }

    function getSavedFFmpegPath() {
        try {
            if (app.settings.haveSetting(MP3_SETTINGS_SECTION, MP3_SETTINGS_KEY_FFMPEG_PATH)) {
                return trimString(app.settings.getSetting(MP3_SETTINGS_SECTION, MP3_SETTINGS_KEY_FFMPEG_PATH));
            }
        } catch (e) {}
        return "";
    }

    function saveFFmpegPath(pathValue) {
        try {
            app.settings.saveSetting(MP3_SETTINGS_SECTION, MP3_SETTINGS_KEY_FFMPEG_PATH, trimString(pathValue));
        } catch (e) {}
    }

    function resolveHardLinkedFFmpegPath() {
        if (verifyFFmpegBinary(MP3_HARD_LINKED_FFMPEG_PATH)) return MP3_HARD_LINKED_FFMPEG_PATH;

        var userProfile = $.getenv("USERPROFILE");
        if (userProfile && trimString(userProfile) !== "") {
            var candidate = trimString(userProfile) + "\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-8.0-full_build\\bin\\ffmpeg.exe";
            if (verifyFFmpegBinary(candidate)) return candidate;
        }
        return null;
    }

    function getLocalAppDataPath() {
        var localAppData = $.getenv("LOCALAPPDATA");
        if (localAppData && trimString(localAppData) !== "") return trimString(localAppData);

        var roamingPath = Folder.userData.fsName;
        if (roamingPath && /\\Roaming$/i.test(roamingPath)) {
            return roamingPath.replace(/\\Roaming$/i, "\\Local");
        }
        return "";
    }

    function findInWinGetPackages() {
        var localAppData = getLocalAppDataPath();
        if (!localAppData) return null;

        var linksPath = localAppData + "\\Microsoft\\WinGet\\Links\\ffmpeg.exe";
        if (verifyFFmpegBinary(linksPath)) return linksPath;

        var packagesDir = new Folder(localAppData + "\\Microsoft\\WinGet\\Packages");
        if (!packagesDir.exists) return null;

        var allEntries = packagesDir.getFiles();
        for (var i = 0; i < allEntries.length; i++) {
            var root = allEntries[i];
            if (!(root instanceof Folder) || !root.name || root.name.indexOf("Gyan.FFmpeg") !== 0) continue;

            var childEntries = root.getFiles();
            for (var j = 0; j < childEntries.length; j++) {
                if (!(childEntries[j] instanceof Folder)) continue;
                var candidate = childEntries[j].fsName + "\\bin\\ffmpeg.exe";
                if (verifyFFmpegBinary(candidate)) return candidate;
            }
        }
        return null;
    }

    function resolveFFmpegExecutable() {
        if (verifyFFmpegBinary(mp3FfmpegPathCache)) return mp3FfmpegPathCache;

        var hardLinked = resolveHardLinkedFFmpegPath();
        if (hardLinked) {
            mp3FfmpegPathCache = hardLinked;
            saveFFmpegPath(hardLinked);
            return hardLinked;
        }

        var savedPath = getSavedFFmpegPath();
        if (verifyFFmpegBinary(savedPath)) {
            mp3FfmpegPathCache = savedPath;
            return savedPath;
        }

        var whereResult = trimString(system.callSystem('cmd.exe /c where ffmpeg 2>nul'));
        if (whereResult !== "") {
            var lines = whereResult.split(/\r?\n/);
            for (var i = 0; i < lines.length; i++) {
                var candidateFromWhere = trimString(lines[i]);
                if (verifyFFmpegBinary(candidateFromWhere)) {
                    mp3FfmpegPathCache = candidateFromWhere;
                    saveFFmpegPath(candidateFromWhere);
                    return candidateFromWhere;
                }
            }
        }

        var wingetPath = findInWinGetPackages();
        if (wingetPath) {
            mp3FfmpegPathCache = wingetPath;
            saveFFmpegPath(wingetPath);
            return wingetPath;
        }

        var commonPaths = [
            "C:\\ffmpeg\\bin\\ffmpeg.exe",
            "C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe",
            "C:\\Program Files (x86)\\ffmpeg\\bin\\ffmpeg.exe"
        ];

        for (var c = 0; c < commonPaths.length; c++) {
            if (verifyFFmpegBinary(commonPaths[c])) {
                mp3FfmpegPathCache = commonPaths[c];
                saveFFmpegPath(commonPaths[c]);
                return commonPaths[c];
            }
        }

        return null;
    }

    function getOutputMP3Path(inputPath) {
        var extIndex = inputPath.lastIndexOf(".");
        if (extIndex === -1) return inputPath + "_RawAudio.mp3";
        return inputPath.substring(0, extIndex) + "_RawAudio.mp3";
    }

    function hasNonEmptyFile(filePath) {
        if (!filePath) return false;
        try {
            var f = new File(filePath);
            return !!(f.exists && f.length > 0);
        } catch (e) {
            return false;
        }
    }

    function getUniqueMP3Path(basePath) {
        if (!basePath) return "";
        var dot = basePath.lastIndexOf(".");
        var stem = (dot > -1) ? basePath.substring(0, dot) : basePath;
        var ext = (dot > -1) ? basePath.substring(dot) : ".mp3";

        for (var i = 1; i <= 99; i++) {
            var suffix = (i < 10 ? "_0" : "_") + i;
            var candidate = stem + suffix + ext;
            try {
                if (!(new File(candidate)).exists) return candidate;
            } catch (e) {}
        }
        return stem + "_" + (new Date().getTime()) + ext;
    }

    function addUniqueVideoSource(targetList, seen, layer) {
        if (!(layer instanceof AVLayer) || !layer.source || !(layer.source instanceof FootageItem)) return;
        if (!layer.source.file) return;

        var isVideoLayer = false;
        try { isVideoLayer = !!layer.hasVideo; } catch (eHasVideo) { isVideoLayer = false; }
        if (!isVideoLayer) return;

        var sourceFile = layer.source.file;
        var key = sourceFile.fsName.toLowerCase();
        if (!seen[key]) {
            seen[key] = true;
            targetList.push(layer.source);
        }
    }

    function collectSelectedVideoSources(comp) {
        var output = [];
        var seen = {};
        if (!comp || !(comp instanceof CompItem) || !comp.selectedLayers || comp.selectedLayers.length === 0) return output;

        for (var i = 0; i < comp.selectedLayers.length; i++) {
            addUniqueVideoSource(output, seen, comp.selectedLayers[i]);
        }
        return output;
    }

    function tryFFmpegMP3Commands(ffmpegPath, inputPath, outputPath) {
        var commands = [];
        commands.push('cmd.exe /c ""' + ffmpegPath + '" -y -i "' + inputPath + '" -map a:0? -vn -sn -dn -c:a libmp3lame -q:a 2 "' + outputPath + '" 2>&1"');
        commands.push('cmd.exe /c ""' + ffmpegPath + '" -y -i "' + inputPath + '" -map a:0? -vn -sn -dn -c:a libmp3lame -b:a 192k "' + outputPath + '" 2>&1"');
        commands.push('cmd.exe /c ""' + ffmpegPath + '" -y -i "' + inputPath + '" -map a:0? -vn -sn -dn -q:a 0 "' + outputPath + '" 2>&1"');

        var lastOut = "";
        for (var i = 0; i < commands.length; i++) {
            lastOut = system.callSystem(commands[i]);
            var outFile = new File(outputPath);
            if (outFile.exists && outFile.length > 0) {
                return { ok: true, method: i + 1, output: lastOut };
            }
        }
        return { ok: false, method: 0, output: lastOut };
    }

    function findProjectFootageByPath(proj, filePath) {
        if (!proj || !filePath) return null;
        var target = filePath.toLowerCase();
        for (var i = 1; i <= proj.numItems; i++) {
            var item = proj.item(i);
            if (!(item instanceof FootageItem) || !item.file) continue;
            try {
                if (item.file.fsName.toLowerCase() === target) return item;
            } catch (e) {}
        }
        return null;
    }

    function importOrReuseMP3(proj, outputPath, targetParentFolder) {
        var existing = findProjectFootageByPath(proj, outputPath);
        if (existing) {
            try { existing.parentFolder = targetParentFolder; } catch (eParent1) {}
            return existing;
        }

        var outFile = new File(outputPath);
        if (!outFile.exists) return null;

        try {
            var imported = proj.importFile(new ImportOptions(outFile));
            try { imported.parentFolder = targetParentFolder; } catch (eParent2) {}
            return imported;
        } catch (eImport) {
            return null;
        }
    }

    function getOutputWAVPath(inputPath) {
        var extIndex = inputPath.lastIndexOf(".");
        if (extIndex === -1) return inputPath + "_AE.wav";
        return inputPath.substring(0, extIndex) + "_AE.wav";
    }

    function tryFFmpegFLACToWAV(ffmpegPath, inputPath, outputPath) {
        var command = 'cmd.exe /c ""' + ffmpegPath +
            '" -y -i "' + inputPath +
            '" -map 0:a:0 -vn -sn -dn -c:a pcm_s24le -ar 48000 "' +
            outputPath + '" 2>&1"';
        var output = "";
        try { output = system.callSystem(command); } catch (eCallFlac) {
            return { ok: false, output: eCallFlac.toString() };
        }
        return {
            ok: hasNonEmptyFile(outputPath),
            output: output
        };
    }

    function getOrCreateProjectFolder(folderName) {
        if (!app.project) return null;
        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            if (item instanceof FolderItem && item.name === folderName) return item;
        }
        try { return app.project.items.addFolder(folderName); } catch (eAddFolder) {}
        return app.project.rootFolder;
    }

    function convertFLACFilesToWAV(files, addToComp, statusText, silent) {
        function setFlacStatus(message) {
            if (!statusText) return;
            statusText.text = "FLAC: " + message;
            statusText.helpTip = message;
            try { statusText.parent.layout.layout(true); } catch (eFlacLayout) {}
            try { statusText.window.update(); } catch (eFlacUpdate) {}
        }

        if (!app.project) {
            if(!silent)alert("Open an After Effects project first.");
            return { success: 0, failed: 0 };
        }
        if (!files || files.length === 0) {
            if(!silent)alert("Choose one or more FLAC files first.");
            return { success: 0, failed: 0 };
        }

        var comp = null;
        if (addToComp) {
            comp = app.project.activeItem;
            if (!comp || !(comp instanceof CompItem)) {
                if(!silent)alert("Select an active composition before using Add to Comp.");
                return { success: 0, failed: files.length };
            }
        }

        setFlacStatus("Resolving FFmpeg...");
        var ffmpegPath = resolveFFmpegExecutable();
        if (!ffmpegPath) {
            if(!silent)alert("FFmpeg was not found. Open MP3 Tools to auto-detect or browse to ffmpeg.exe.");
            setFlacStatus("FFmpeg not found");
            return { success: 0, failed: files.length };
        }

        var destinationFolder = getOrCreateProjectFolder("Converted WAV");
        var successCount = 0;
        var failedCount = 0;
        var reusedCount = 0;
        var failureNames = [];

        app.beginUndoGroup(addToComp ? "Convert FLAC And Add To Comp" : "Convert And Import FLAC");
        try {
            for (var i = 0; i < files.length; i++) {
                var inputFile = files[i] instanceof File ? files[i] : new File(files[i]);
                if (!inputFile.exists || !/\.flac$/i.test(inputFile.name)) {
                    failedCount++;
                    failureNames.push(inputFile.name || String(files[i]));
                    continue;
                }

                setFlacStatus("Converting " + (i + 1) + "/" + files.length + ": " + inputFile.name);
                var outputPath = getOutputWAVPath(inputFile.fsName);
                var reusedOutput = hasNonEmptyFile(outputPath);

                if (!reusedOutput) {
                    var brokenOutput = new File(outputPath);
                    if (brokenOutput.exists) {
                        try { brokenOutput.remove(); } catch (eRemoveBrokenWav) {}
                    }
                    var conversion = tryFFmpegFLACToWAV(
                        ffmpegPath,
                        inputFile.fsName,
                        outputPath
                    );
                    if (!conversion.ok) {
                        failedCount++;
                        failureNames.push(inputFile.name);
                        continue;
                    }
                } else {
                    reusedCount++;
                }

                var imported = importOrReuseMP3(
                    app.project,
                    outputPath,
                    destinationFolder || app.project.rootFolder
                );
                if (!imported) {
                    failedCount++;
                    failureNames.push(inputFile.name);
                    continue;
                }

                if (addToComp && comp) {
                    try {
                        var audioLayer = comp.layers.add(imported);
                        audioLayer.startTime = comp.time;
                        audioLayer.name = imported.name;
                    } catch (eAddWavToComp) {
                        failedCount++;
                        failureNames.push(inputFile.name + " (imported, but could not add to comp)");
                        continue;
                    }
                }
                successCount++;
            }
        } catch (eConvertFlac) {
            if(!silent)alert("FLAC conversion failed: " + eConvertFlac.toString());
        } finally {
            app.endUndoGroup();
        }

        setFlacStatus(
            "Done " + successCount + "/" + files.length +
            (reusedCount > 0 ? " (" + reusedCount + " existing WAV reused)" : "")
        );

        var summary = successCount + " of " + files.length +
            " FLAC file(s) converted/imported successfully.";
        if (addToComp && successCount > 0) {
            summary += "\nThe converted WAV layer(s) were added at the playhead.";
        }
        if (reusedCount > 0) {
            summary += "\nExisting WAV files reused: " + reusedCount + ".";
        }
        if (failedCount > 0) {
            summary += "\n\nFailed: " + failedCount;
            if (failureNames.length > 0) summary += "\n" + failureNames.join("\n");
        }
        if(!silent)alert(summary);
        return { success: successCount, failed: failedCount, total: files.length, message: summary };
    }

    function collectSelectedProjectFLACFiles() {
        var files = [];
        var seen = {};

        function addFLACFile(fileObj) {
            if (!fileObj || !(fileObj instanceof File) || !fileObj.exists) return;
            if (!/\.flac$/i.test(fileObj.name)) return;
            var key = "";
            try { key = fileObj.fsName.toLowerCase(); } catch (eFlacKey) {
                key = String(fileObj).toLowerCase();
            }
            if (seen[key]) return;
            seen[key] = true;
            files.push(fileObj);
        }

        if (!app.project) return files;

        // Project-panel footage selection.
        try {
            var projectSelection = app.project.selection;
            for (var i = 0; i < projectSelection.length; i++) {
                var item = projectSelection[i];
                if (item instanceof FootageItem && item.file) addFLACFile(item.file);
            }
        } catch (eProjectFlacSelection) {}

        // Active-composition layer selection, when its source points to FLAC.
        try {
            var comp = app.project.activeItem;
            if (comp && comp instanceof CompItem) {
                var selectedLayers = comp.selectedLayers;
                for (var j = 0; j < selectedLayers.length; j++) {
                    var layer = selectedLayers[j];
                    if (layer instanceof AVLayer &&
                        layer.source instanceof FootageItem &&
                        layer.source.file) {
                        addFLACFile(layer.source.file);
                    }
                }
            }
        } catch (eCompFlacSelection) {}

        return files;
    }

    function convertSelectedLayersToMP3(statusText) {
        function setStatus(msg){
            if(statusText){statusText.text="MP3: "+msg;statusText.helpTip=msg;try{statusText.parent.layout.layout(true);}catch(eLayout){}try{statusText.window.update();}catch(eUpdate){}}
        }
        if(!app.project){setStatus("Open a project first.");return{success:0,failed:0,total:0,message:"Open a project first."};}
        var comp=app.project.activeItem;
        if(!comp||!(comp instanceof CompItem)){setStatus("Select an active composition.");return{success:0,failed:0,total:0,message:"Select an active composition."};}
        var targets=collectSelectedVideoSources(comp);
        if(targets.length===0){setStatus("Select one or more video layers.");return{success:0,failed:0,total:0,message:"Select one or more video layers."};}
        setStatus("Resolving FFmpeg...");
        var ffmpegPath=resolveFFmpegExecutable();
        if(!ffmpegPath){setStatus("FFmpeg not found.");return{success:0,failed:targets.length,total:targets.length,message:"FFmpeg was not found."};}
        var successCount=0,failCount=0,proj=app.project;
        app.beginUndoGroup("Bipin Studio — Extract MP3");
        try{
            for(var i=0;i<targets.length;i++){
                var footage=targets[i],inputPath=footage.file.fsName,outputPath=getOutputMP3Path(inputPath);
                setStatus("Converting "+(i+1)+"/"+targets.length+": "+footage.name);
                if(hasNonEmptyFile(outputPath)){
                    if(importOrReuseMP3(proj,outputPath,footage.parentFolder)){successCount++;continue;}
                }
                if((new File(outputPath)).exists&&!hasNonEmptyFile(outputPath)){
                    try{(new File(outputPath)).remove();}catch(eRemove){}
                    if((new File(outputPath)).exists)outputPath=getUniqueMP3Path(outputPath);
                }
                var result=tryFFmpegMP3Commands(ffmpegPath,inputPath,outputPath);
                if(!result.ok){failCount++;continue;}
                if(importOrReuseMP3(proj,outputPath,footage.parentFolder))successCount++;else failCount++;
            }
        }catch(e){failCount=targets.length-successCount;setStatus("Failed: "+e.toString());return{success:successCount,failed:failCount,total:targets.length,message:"MP3 conversion failed: "+e.toString()};}
        finally{app.endUndoGroup();}
        var message="Done "+successCount+"/"+targets.length+(failCount?" ("+failCount+" failed)":"");setStatus(message);
        return{success:successCount,failed:failCount,total:targets.length,message:message};
    }

    function getLayerSourceSize(layer, comp) {
        var w = comp.width;
        var h = comp.height;
        try {
            if (layer.sourceRectAtTime) {
                var includeExtents = false;
                try { includeExtents = layer.matchName === "ADBE Vector Layer"; } catch (eLayerType) {}
                var r = layer.sourceRectAtTime(comp.time, includeExtents);
                if (r && r.width > 0 && r.height > 0) {
                    w = r.width;
                    h = r.height;
                    return { width: w, height: h, left: r.left, top: r.top };
                }
            }
        } catch (e) {}

        try {
            if (layer.source && layer.source.width && layer.source.height) {
                w = layer.source.width;
                h = layer.source.height;
            }
        } catch (e2) {}

        return { width: w, height: h, left: 0, top: 0 };
    }

    function bsValueAt(prop,time){
        try{return prop.valueAtTime(time,false);}catch(eValueAt){try{return prop.value;}catch(eValue){return null;}}
    }

    function bsSetAtCurrentTime(prop,value,time){
        if(!prop)return false;
        try{
            if(prop.numKeys>0)prop.setValueAtTime(time,value);
            else prop.setValue(value);
            return true;
        }catch(eSetCurrent){
            try{prop.setValueAtTime(time,value);return true;}catch(eSetCurrent2){return false;}
        }
    }

    function bsRotateX(v,degrees){var r=Number(degrees||0)*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return[v[0],v[1]*c-v[2]*s,v[1]*s+v[2]*c];}
    function bsRotateY(v,degrees){var r=Number(degrees||0)*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return[v[0]*c+v[2]*s,v[1],-v[0]*s+v[2]*c];}
    function bsRotateZ(v,degrees){var r=Number(degrees||0)*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return[v[0]*c-v[1]*s,v[0]*s+v[1]*c,v[2]];}

    function bsAnchorPositionValue(posProp,time){
        try{
            if(posProp.dimensionsSeparated){
                var x=bsValueAt(posProp.getSeparationFollower(0),time),y=bsValueAt(posProp.getSeparationFollower(1),time),out=[Number(x),Number(y)];
                try{out.push(Number(bsValueAt(posProp.getSeparationFollower(2),time)));}catch(eSeparatedZ){}
                return out;
            }
        }catch(eSeparatedPosition){}
        return bsValueAt(posProp,time);
    }

    function bsSetAnchorPosition(posProp,value,time){
        try{
            if(posProp.dimensionsSeparated){
                if(!bsSetAtCurrentTime(posProp.getSeparationFollower(0),value[0],time))return false;
                if(!bsSetAtCurrentTime(posProp.getSeparationFollower(1),value[1],time))return false;
                if(value.length>2)try{if(!bsSetAtCurrentTime(posProp.getSeparationFollower(2),value[2],time))return false;}catch(eSetSeparatedZ){}
                return true;
            }
        }catch(eSetSeparatedPosition){}
        return bsSetAtCurrentTime(posProp,value,time);
    }

    function bsValuesNear(a,b,tolerance){
        if(a===null||a===undefined||b===null||b===undefined)return false;
        if(a instanceof Array||b instanceof Array){
            if(!(a instanceof Array)||!(b instanceof Array)||a.length!==b.length)return false;
            for(var i=0;i<a.length;i++)if(Math.abs(Number(a[i])-Number(b[i]))>tolerance)return false;
            return true;
        }
        return Math.abs(Number(a)-Number(b))<=tolerance;
    }

    function moveAnchorTo(layer, comp, hPos, vPos) {
        var wasLocked=false;
        try{wasLocked=!!layer.locked;if(wasLocked)layer.locked=false;}catch(eUnlockAnchor){}
        try{
            var tr=layer.property("ADBE Transform Group");
            if(!tr)return false;
            var anchorProp=tr.property("ADBE Anchor Point"),posProp=tr.property("ADBE Position"),scaleProp=tr.property("ADBE Scale");
            if(!anchorProp||!posProp||!scaleProp)return false;
            try{if(anchorProp.expressionEnabled)throw new Error("Anchor Point is controlled by an expression on "+layer.name+".");}catch(eAnchorExpression){if(String(eAnchorExpression).indexOf("controlled by an expression")>=0)throw eAnchorExpression;}
            try{if(posProp.expressionEnabled)throw new Error("Position is controlled by an expression on "+layer.name+". Disable it before moving the anchor without moving the artwork.");}catch(ePositionExpression){if(String(ePositionExpression).indexOf("controlled by an expression")>=0)throw ePositionExpression;}

            var hx=(hPos===0||hPos==="left")?0:((hPos===1||hPos==="center")?1:2);
            var vy=(vPos===0||vPos==="top")?0:((vPos===1||vPos==="center")?1:2);
            var time=comp.time,oldA=bsValueAt(anchorProp,time),oldP=bsAnchorPositionValue(posProp,time),sc=bsValueAt(scaleProp,time);
            if(!oldA||!oldP||!sc)return false;
            var rect=getLayerSourceSize(layer,comp);
            var tx=rect.left+(hx===0?0:(hx===1?rect.width/2:rect.width));
            var ty=rect.top+(vy===0?0:(vy===1?rect.height/2:rect.height));
            var newA=[tx,ty],dz=0;
            if(oldA.length>2){newA.push(oldA[2]);dz=newA[2]-oldA[2];}
            var delta=[(newA[0]-oldA[0])*(Number(sc[0])||0)/100,(newA[1]-oldA[1])*(Number(sc[1])||0)/100,dz*(Number(sc.length>2?sc[2]:100)||0)/100];
            try{
                if(layer.threeDLayer){
                    var orientation=bsValueAt(tr.property("ADBE Orientation"),time)||[0,0,0];
                    delta=bsRotateX(delta,orientation[0]);delta=bsRotateY(delta,orientation[1]);delta=bsRotateZ(delta,orientation[2]);
                    delta=bsRotateX(delta,bsValueAt(tr.property("ADBE Rotate X"),time)||0);
                    delta=bsRotateY(delta,bsValueAt(tr.property("ADBE Rotate Y"),time)||0);
                    delta=bsRotateZ(delta,bsValueAt(tr.property("ADBE Rotate Z"),time)||0);
                }else delta=bsRotateZ(delta,bsValueAt(tr.property("ADBE Rotate Z"),time)||0);
            }catch(eAnchorRotation){}
            var newP=oldP.slice(0);newP[0]+=delta[0];newP[1]+=delta[1];if(newP.length>2)newP[2]+=delta[2];
            if(!bsSetAtCurrentTime(anchorProp,newA,time))throw new Error("Anchor Point cannot be changed on "+layer.name+".");
            var actualA=bsValueAt(anchorProp,time);
            if(!bsValuesNear(actualA,newA,.01))throw new Error("After Effects did not accept the Anchor Point change on "+layer.name+".");
            if(!bsSetAnchorPosition(posProp,newP,time))throw new Error("Position cannot be compensated on "+layer.name+".");
            var actualP=bsAnchorPositionValue(posProp,time);
            if(!bsValuesNear(actualP,newP,.05))throw new Error("After Effects did not accept the Position compensation on "+layer.name+".");
            try{comp.time=time;layer.selected=true;}catch(eRefreshAnchor){}
            return true;
        }finally{
            try{if(wasLocked)layer.locked=true;}catch(eRelockAnchor){}
        }
    }

    function fitLayerToComp(layer, comp, fitHeightOnly) {
        var tr = layer.property("ADBE Transform Group");
        if (!tr) return;
        var scaleProp = tr.property("ADBE Scale");
        if (!scaleProp) return;

        var src = getLayerSourceSize(layer, comp);
        if (src.width <= 0 || src.height <= 0) return;

        var sx = (comp.width / src.width) * 100.0;
        var sy = (comp.height / src.height) * 100.0;
        var old = scaleProp.value;

        if (fitHeightOnly) {
            scaleProp.setValue([sy, sy, old.length > 2 ? old[2] : sy]);
        } else {
            if (old.length > 2) {
                scaleProp.setValue([sx, sy, old[2]]);
            } else {
                scaleProp.setValue([sx, sy]);
            }
        }
    }

    function fitLayerToCompCover(layer, comp) {
        var tr = layer.property("ADBE Transform Group");
        if (!tr) return;
        var scaleProp = tr.property("ADBE Scale");
        var posProp = tr.property("ADBE Position");
        if (!scaleProp) return;

        var src = getLayerSourceSize(layer, comp);
        if (src.width <= 0 || src.height <= 0) return;

        var sx = (comp.width / src.width) * 100.0;
        var sy = (comp.height / src.height) * 100.0;
        var uniform = Math.max(sx, sy);
        var old = scaleProp.value;

        if (old.length > 2) scaleProp.setValue([uniform, uniform, old[2]]);
        else scaleProp.setValue([uniform, uniform]);

        try {
            var cur = posProp.value;
            if (cur.length > 2) posProp.setValue([comp.width / 2, comp.height / 2, cur[2]]);
            else posProp.setValue([comp.width / 2, comp.height / 2]);
        } catch (ePos) {}
    }

    var beatMarkProWin = null;

    function openBeatMarkProWindow() {
        if (beatMarkProWin && beatMarkProWin instanceof Window) {
            try {
                beatMarkProWin.show();
                beatMarkProWin.active = true;
                beatMarkProWin.layout.layout(true);
                return;
            } catch (eReuse) {
                beatMarkProWin = null;
            }
        }

        function ProBeatMarker(thisObj) {
            var PANEL_TITLE = "BeatMarkPro";
            var VERSION = "1";
            var DEFAULT_SMOOTH_WINDOW = 5;
            var DEFAULT_MIN_BEAT_GAP_SEC = 0.2;
            var DEFAULT_LOCAL_WINDOW_SEC = 2;
            var DEFAULT_LOCAL_THRESH_STRONG = 1.12;
            var DEFAULT_LOCAL_THRESH_ALL = 1.02;

            function clamp(v, mn, mx) {
                if (v < mn) return mn;
                if (v > mx) return mx;
                return v;
            }

            function showErr(msg) {
                alert(msg, PANEL_TITLE);
            }

            function randomLabel() {
                return Math.floor(Math.random() * 16) + 1;
            }

            function strengthLabel(amp, thr) {
                if (amp > (thr * 1.4)) return 1;
                if (amp > (thr * 1.2)) return 11;
                if (amp > thr) return 2;
                return 3;
            }

            function secToTC(s, fps) {
                fps = fps || 30;
                var f = Math.round(s * fps);
                var fs = f % fps;
                var sc = Math.floor(f / fps);
                var m = Math.floor(sc / 60);
                sc %= 60;
                var h = Math.floor(m / 60);
                m %= 60;
                function p(n) { return n < 10 ? "0" + n : "" + n; }
                return p(h) + ":" + p(m) + ":" + p(sc) + ":" + p(fs);
            }

            function setStatus(st, txt) {
                if (!st) return;
                st.text = txt;
                try { st.parent.layout.layout(true); } catch (e) {}
            }

            var _cachedComp = null;

            function getComp() {
                var item = app.project ? app.project.activeItem : null;
                if (item && item instanceof CompItem) {
                    _cachedComp = item;
                    return item;
                }
                if (_cachedComp !== null) {
                    try {
                        var test = _cachedComp.numLayers;
                        return _cachedComp;
                    } catch (e) {
                        _cachedComp = null;
                    }
                }
                if (!app.project) return null;
                for (var i = 1; i <= app.project.numItems; i += 1) {
                    if (app.project.item(i) instanceof CompItem) {
                        _cachedComp = app.project.item(i);
                        return _cachedComp;
                    }
                }
                return null;
            }

            function populateAudioLayers(dd) {
                dd.removeAll();
                var comp = getComp();
                if (!comp) {
                    dd.add("item", "-- open a comp first --");
                    dd.selection = 0;
                    return;
                }
                var added = 0;
                for (var i = 1; i <= comp.numLayers; i += 1) {
                    var lyr = comp.layer(i);
                    if (lyr.hasAudio && lyr.name !== "Audio Amplitude") {
                        var it = dd.add("item", lyr.name);
                        it.layerIndex = i;
                        added++;
                    }
                }
                if (added === 0) dd.add("item", "-- no audio layers --");
                dd.selection = 0;
            }

            function findAmpLayer(comp) {
                if (!comp) return null;
                for (var i = 1; i <= comp.numLayers; i += 1) {
                    if (comp.layer(i).name === "Audio Amplitude") return comp.layer(i);
                }
                return null;
            }

            function findFirstKeyedProp(group) {
                for (var i = 1; i <= group.numProperties; i += 1) {
                    try {
                        var p = group.property(i);
                        if (p.numKeys && p.numKeys > 0) return p;
                        if (p.numProperties && p.numProperties > 0) {
                            var found = findFirstKeyedProp(p);
                            if (found) return found;
                        }
                    } catch (e) {}
                }
                return null;
            }

            function readAmplitudeKeyframes(ampLayer) {
                var data = [];
                if (!ampLayer) return data;
                var fx = null;
                try {
                    fx = ampLayer.property("ADBE Effect Parade");
                } catch (e) {
                    return data;
                }
                if (!fx || fx.numProperties === 0) return data;

                var sliderProp = null;
                var names = ["Both Channels", "Left Channel", "Right Channel"];
                for (var n = 0; n < names.length; n += 1) {
                    for (var i = 1; i <= fx.numProperties; i += 1) {
                        try {
                            var effect = fx.property(i);
                            if (effect.name === names[n]) {
                                for (var j = 1; j <= effect.numProperties; j += 1) {
                                    try {
                                        var prop = effect.property(j);
                                        if (prop.numKeys && prop.numKeys > 0) {
                                            sliderProp = prop;
                                            break;
                                        }
                                    } catch (eInner) {}
                                }
                            }
                            if (sliderProp) break;
                        } catch (eFx) {}
                    }
                    if (sliderProp) break;
                }
                if (!sliderProp) sliderProp = findFirstKeyedProp(fx);
                if (!sliderProp || !sliderProp.numKeys || sliderProp.numKeys === 0) return data;

                for (var k = 1; k <= sliderProp.numKeys; k += 1) {
                    try {
                        var t = sliderProp.keyTime(k);
                        var v = sliderProp.keyValue(k);
                        data.push({ time: t, value: (typeof v === "number") ? Math.abs(v) : 0 });
                    } catch (eKey) {}
                }
                return data;
            }

            function smooth(data, win) {
                var out = [];
                var half = Math.floor(win / 2);
                var len = data.length;
                for (var i = 0; i < len; i += 1) {
                    var sum = 0;
                    var cnt = 0;
                    for (var j = Math.max(0, i - half); j <= Math.min(len - 1, i + half); j += 1) {
                        sum += data[j].value;
                        cnt++;
                    }
                    out.push({ time: data[i].time, value: cnt > 0 ? sum / cnt : 0 });
                }
                return out;
            }

            function calcStats(data) {
                var avg = 0;
                var std = 0;
                if (!data || data.length === 0) return { avg: 0, std: 0.0001 };

                var i;
                for (i = 0; i < data.length; i += 1) avg += data[i].value;
                avg = avg / data.length;

                var varSum = 0;
                for (i = 0; i < data.length; i += 1) {
                    var d = data[i].value - avg;
                    varSum += d * d;
                }
                std = Math.sqrt(varSum / Math.max(1, data.length - 1));
                if (std < 0.0001) std = 0.0001;

                return { avg: avg, std: std };
            }

            function getBandProfile(bandName, strongOnly) {
                var profile = {
                    smoothWindow: DEFAULT_SMOOTH_WINDOW,
                    localWindowSec: DEFAULT_LOCAL_WINDOW_SEC,
                    minGapSec: DEFAULT_MIN_BEAT_GAP_SEC,
                    localThreshold: strongOnly ? DEFAULT_LOCAL_THRESH_STRONG : DEFAULT_LOCAL_THRESH_ALL,
                    globalThreshold: strongOnly ? 1.16 : 1.06,
                    transientWeight: strongOnly ? 0.35 : 0.25,
                    ampWeight: 1.0
                };

                switch (bandName) {
                    case "Very Low":
                        profile.smoothWindow = 11;
                        profile.localWindowSec = 2.8;
                        profile.minGapSec = strongOnly ? 0.55 : 0.42;
                        profile.localThreshold = strongOnly ? 1.17 : 1.07;
                        profile.globalThreshold = strongOnly ? 1.18 : 1.08;
                        profile.transientWeight = strongOnly ? 0.22 : 0.16;
                        break;
                    case "Low":
                        profile.smoothWindow = 9;
                        profile.localWindowSec = 2.4;
                        profile.minGapSec = strongOnly ? 0.48 : 0.35;
                        profile.localThreshold = strongOnly ? 1.15 : 1.05;
                        profile.globalThreshold = strongOnly ? 1.17 : 1.07;
                        profile.transientWeight = strongOnly ? 0.27 : 0.20;
                        break;
                    case "High":
                        profile.smoothWindow = 3;
                        profile.localWindowSec = 1.5;
                        profile.minGapSec = strongOnly ? 0.30 : 0.20;
                        profile.localThreshold = strongOnly ? 1.10 : 1.01;
                        profile.globalThreshold = strongOnly ? 1.12 : 1.02;
                        profile.transientWeight = strongOnly ? 0.58 : 0.48;
                        break;
                    case "Very High":
                        profile.smoothWindow = 3;
                        profile.localWindowSec = 1.25;
                        profile.minGapSec = strongOnly ? 0.24 : 0.16;
                        profile.localThreshold = strongOnly ? 1.08 : 1.0;
                        profile.globalThreshold = strongOnly ? 1.10 : 1.0;
                        profile.transientWeight = strongOnly ? 0.74 : 0.62;
                        break;
                    case "Medium":
                    default:
                        break;
                }

                return profile;
            }

            function valueNearTime(raw, t, fallback) {
                if (!raw || raw.length === 0) return fallback;
                var best = fallback;
                var bestDelta = 999999;
                for (var i = 0; i < raw.length; i += 1) {
                    var dt = Math.abs(raw[i].time - t);
                    if (dt < bestDelta) {
                        bestDelta = dt;
                        best = raw[i].value;
                    }
                    if (dt < 0.0005) break;
                }
                return best;
            }

            function localAvg(sm, t, win) {
                var sum = 0;
                var cnt = 0;
                for (var i = 0; i < sm.length; i += 1) {
                    if (Math.abs(sm[i].time - t) <= win) {
                        sum += sm[i].value;
                        cnt++;
                    }
                }
                return cnt > 0 ? sum / cnt : 0;
            }

            function detectPeaks(sm, raw, strongOnly, profile) {
                if (sm.length < 3) return [];
                var localMult = profile.localThreshold;
                var allPeaks = [];
                var smStats = calcStats(sm);
                var rawStats = calcStats(raw);

                for (var i = 1; i < sm.length - 1; i += 1) {
                    if (sm[i].value > sm[i - 1].value && sm[i].value >= sm[i + 1].value) {
                        var rawAmp = valueNearTime(raw, sm[i].time, sm[i].value);
                        var rise = sm[i].value - sm[i - 1].value;
                        var fall = sm[i].value - sm[i + 1].value;
                        var transRise = Math.max(0, rise);
                        var sharpness = Math.max(0, Math.min(rise, fall));

                        var ampNorm = clamp((rawAmp - rawStats.avg) / rawStats.std, -4, 8);
                        var transNorm = clamp((transRise + 0.5 * sharpness) / smStats.std, 0, 8);
                        var score = (ampNorm * profile.ampWeight) + (transNorm * profile.transientWeight);

                        allPeaks.push({
                            time: sm[i].time,
                            amp: rawAmp,
                            smAmp: sm[i].value,
                            transientStrength: transRise,
                            score: score
                        });
                    }
                }
                if (allPeaks.length === 0) return [];

                var globalSum = 0;
                for (var s = 0; s < sm.length; s += 1) globalSum += sm[s].value;
                var globalAvg = globalSum / sm.length;

                var candidates = [];
                for (var c = 0; c < allPeaks.length; c += 1) {
                    var lAvg = localAvg(sm, allPeaks[c].time, profile.localWindowSec);
                    if (lAvg < 0.001) continue;
                    if (
                        allPeaks[c].smAmp >= (lAvg * localMult) &&
                        allPeaks[c].smAmp >= (globalAvg * profile.globalThreshold)
                    ) {
                        candidates.push(allPeaks[c]);
                    }
                }

                if (strongOnly && candidates.length > 2) {
                    var scored = [];
                    for (var x = 0; x < candidates.length; x += 1) {
                        var avgLocal = localAvg(sm, candidates[x].time, profile.localWindowSec);
                        var rel = avgLocal > 0 ? candidates[x].smAmp / avgLocal : 0;
                        scored.push({ peak: candidates[x], score: (rel * 0.65) + (candidates[x].score * 0.35) });
                    }
                    scored.sort(function (a, b) { return b.score - a.score; });
                    var keep = Math.ceil(scored.length * 0.72);
                    candidates = [];
                    for (var y = 0; y < keep; y += 1) candidates.push(scored[y].peak);
                    candidates.sort(function (a, b) { return a.time - b.time; });
                }

                var effectiveGap = strongOnly ? Math.max(profile.minGapSec, 0.2) : profile.minGapSec;
                var beats = [];
                var lastTime = -Infinity;
                for (var b = 0; b < candidates.length; b += 1) {
                    if ((candidates[b].time - lastTime) >= effectiveGap) {
                        beats.push(candidates[b]);
                        lastTime = candidates[b].time;
                    } else if (beats.length > 0 && candidates[b].score > beats[beats.length - 1].score) {
                        beats[beats.length - 1] = candidates[b];
                        lastTime = candidates[b].time;
                    }
                }
                return beats;
            }

            function getRange(comp, layer) {
                var waS = comp.workAreaStart;
                var waE = comp.workAreaStart + comp.workAreaDuration;
                var lS = layer.inPoint || 0;
                var lE = layer.outPoint || comp.duration;
                var s = Math.max(waS, lS);
                var e = Math.min(waE, lE);
                if (e <= s) {
                    s = lS;
                    e = lE;
                }
                if (e <= s) {
                    s = 0;
                    e = comp.duration;
                }
                return { start: s, end: e };
            }

            function doGenerate(ui) {
                var comp = getComp();
                if (!comp) {
                    showErr("No active composition found.\nPlease open a composition first.");
                    return;
                }

                var ampLayer = findAmpLayer(comp);
                if (!ampLayer) {
                    showErr("No Audio Amplitude layer found in the comp.\n\nPlease create it manually first:\n1. Select your audio layer in the timeline\n2. Go to Animation > Keyframe Assistant > Convert Audio to Keyframes\n3. Then click Generate Beat Markers again");
                    setStatus(ui.st, "No amplitude layer found. Create it manually first.");
                    return;
                }

                var targetLayer = null;
                if (ui.audioDd.selection && ui.audioDd.selection.layerIndex) {
                    try {
                        var sel = comp.layer(ui.audioDd.selection.layerIndex);
                        if (sel && sel.hasAudio) targetLayer = sel;
                    } catch (eSel) {}
                }

                if (!targetLayer) {
                    for (var i = 1; i <= comp.numLayers; i += 1) {
                        var lyr = comp.layer(i);
                        if (lyr.hasAudio && lyr.name !== "Audio Amplitude") {
                            targetLayer = lyr;
                            break;
                        }
                    }
                }

                if (!targetLayer) {
                    showErr("No audio layer found to place markers on.\nMake sure an audio layer exists in the comp.");
                    return;
                }

                app.beginUndoGroup("ProBeatMarker: Generate Beat Markers");
                try {
                    setStatus(ui.st, "Reading amplitude keyframes...");
                    var raw = readAmplitudeKeyframes(ampLayer);
                    if (raw.length === 0) {
                        showErr("No keyframe data found on the Audio Amplitude layer.\n\nThe amplitude layer exists but has no keyframes.\nTry deleting it and creating it again:\n1. Delete the Audio Amplitude layer\n2. Select your audio layer\n3. Animation > Keyframe Assistant > Convert Audio to Keyframes\n4. Click Generate again");
                        setStatus(ui.st, "No keyframe data found on amplitude layer.");
                        app.endUndoGroup();
                        return;
                    }

                    setStatus(ui.st, "Analyzing " + raw.length + " samples...");
                    var range = getRange(comp, targetLayer);
                    var inRange = [];
                    for (var r = 0; r < raw.length; r += 1) {
                        if (raw[r].time >= range.start && raw[r].time <= range.end) inRange.push(raw[r]);
                    }
                    if (inRange.length < 3) {
                        inRange = raw;
                        range = { start: raw[0].time, end: raw[raw.length - 1].time };
                    }

                    var bandName = "Medium";
                    if (ui.bandDD && ui.bandDD.selection) bandName = ui.bandDD.selection.text;

                    var isStrongMode = !(ui.modeDD.selection && ui.modeDD.selection.index === 1);
                    var profile = getBandProfile(bandName, isStrongMode);
                    var sm = smooth(inRange, profile.smoothWindow);
                    var beats = detectPeaks(sm, inRange, isStrongMode, profile);
                    if (beats.length === 0) {
                        var fallbackProfile = getBandProfile(bandName, false);
                        var smFallback = smooth(inRange, fallbackProfile.smoothWindow);
                        beats = detectPeaks(smFallback, inRange, false, fallbackProfile);
                    }

                    if (beats.length === 0) {
                        showErr("No beats detected.\n\nTry:\n- Switch to 'All Beats' mode\n- Make sure the audio has audible content\n- Widen the Work Area");
                        setStatus(ui.st, "No beats found. Try All Beats or another Band Focus.");
                        app.endUndoGroup();
                        return;
                    }

                    setStatus(ui.st, "Placing " + beats.length + " markers on \"" + targetLayer.name + "\"...");

                    var nameMode = 0;
                    if (ui.nameGrp.cusRadio.value) nameMode = 1;
                    if (ui.nameGrp.seqRadio.value) nameMode = 2;

                    var cusText = ui.nameGrp.cusInput.text || "Beat";
                    var seqText = ui.nameGrp.seqInput.text || "Beat";

                    var colMode = 0;
                    if (ui.colorGrp.singRadio.value) colMode = 1;
                    if (ui.colorGrp.strRadio.value) colMode = 2;

                    var sumA = 0;
                    for (var a = 0; a < inRange.length; a += 1) sumA += inRange[a].value;
                    var avgAmp = sumA / inRange.length;

                    var mkrs = comp.markerProperty;
                    for (var m = 0; m < beats.length; m += 1) {
                        var comment = "Beat";
                        if (nameMode === 1) comment = cusText;
                        else if (nameMode === 2) comment = seqText + " " + (m + 1);

                        var mv = new MarkerValue(comment);
                        var labelVal = 3;
                        if (colMode === 0) labelVal = randomLabel();
                        else if (colMode === 1) labelVal = ui.colorGrp.singDD.selection ? (ui.colorGrp.singDD.selection.index + 1) : 3;
                        else labelVal = strengthLabel(beats[m].amp, avgAmp);

                        try { mv.label = labelVal; } catch (eLabel) {}
                        mkrs.setValueAtTime(beats[m].time, mv);
                    }

                    try {
                        ampLayer.enabled = false;
                        ampLayer.shy = true;
                    } catch (eHide) {}

                    setStatus(ui.st, "Done! " + beats.length + " comp markers placed (" + secToTC(range.start) + " - " + secToTC(range.end) + ")");
                } catch (eGen) {
                    showErr("Error during generation:\n" + eGen.toString() + "\nLine: " + (eGen.line || "?"));
                    setStatus(ui.st, "Error - check alert.");
                }
                app.endUndoGroup();
            }

            function doClear(audioDd, st) {
                var comp = getComp();
                if (!comp) {
                    showErr("No active composition.");
                    return;
                }

                var layer = null;
                if (audioDd.selection && audioDd.selection.layerIndex) {
                    try { layer = comp.layer(audioDd.selection.layerIndex); } catch (eSel) {}
                }
                if (!layer) {
                    for (var i = 1; i <= comp.numLayers; i += 1) {
                        var lyr = comp.layer(i);
                        if (lyr.hasAudio && lyr.name !== "Audio Amplitude") {
                            layer = lyr;
                            break;
                        }
                    }
                }

                app.beginUndoGroup("ProBeatMarker: Clear Markers");
                try {
                    var m = comp.markerProperty;
                    var n = m.numKeys;
                    if (n === 0) {
                        setStatus(st, "No comp markers to clear.");
                        app.endUndoGroup();
                        return;
                    }
                    for (var k = n; k >= 1; k -= 1) m.removeKey(k);
                    setStatus(st, "Cleared " + n + " comp marker(s).");
                } catch (eClear) {
                    showErr("Error clearing markers:\n" + eClear.toString());
                }
                app.endUndoGroup();
            }

            function doCleanup(st) {
                var comp = getComp();
                if (!comp) {
                    showErr("No active composition.");
                    return;
                }
                app.beginUndoGroup("ProBeatMarker: Cleanup");
                var count = 0;
                for (var i = comp.numLayers; i >= 1; i -= 1) {
                    try {
                        if (comp.layer(i).name === "Audio Amplitude") {
                            comp.layer(i).remove();
                            count++;
                        }
                    } catch (eRemove) {}
                }
                setStatus(st, count > 0 ? ("Removed " + count + " Audio Amplitude layer(s).") : "No amplitude layers to remove.");
                app.endUndoGroup();
            }

            function buildUI(hostObj) {
                var win = hostObj instanceof Panel ? hostObj : new Window("palette", PANEL_TITLE + " v" + VERSION, undefined, { resizeable: true });
                win.orientation = "column";
                win.alignChildren = ["fill", "top"];
                win.spacing = 4;
                win.margins = 8;

                var p1 = win.add("panel", undefined, "Audio Layer (place markers on)");
                p1.orientation = "column";
                p1.alignChildren = ["fill", "top"];
                p1.margins = [10, 18, 10, 8];
                p1.spacing = 6;

                var gAudioRow = p1.add("group");
                gAudioRow.alignment = ["fill", "center"];
                var audioDd = gAudioRow.add("dropdownlist", undefined, []);
                audioDd.alignment = ["fill", "center"];
                var btnRefresh = gAudioRow.add("button", undefined, "Refresh");
                btnRefresh.preferredSize = [65, 24];
                populateAudioLayers(audioDd);

                var ampInfo = p1.add("statictext", undefined, "");
                ampInfo.alignment = ["fill", "center"];

                function updateAmpStatus() {
                    var comp = null;
                    var active = app.project ? app.project.activeItem : null;
                    if (active && active instanceof CompItem) {
                        comp = active;
                        _cachedComp = comp;
                    } else if (_cachedComp !== null) {
                        try {
                            var test = _cachedComp.numLayers;
                            comp = _cachedComp;
                        } catch (eCache) {
                            _cachedComp = null;
                        }
                    }

                    if (!comp && app.project) {
                        for (var i = 1; i <= app.project.numItems; i += 1) {
                            if (app.project.item(i) instanceof CompItem) {
                                comp = app.project.item(i);
                                _cachedComp = comp;
                                break;
                            }
                        }
                    }

                    var amp = comp ? findAmpLayer(comp) : null;
                    if (amp) ampInfo.text = "Amplitude layer found - ready to generate.";
                    else ampInfo.text = "No amplitude layer. Create it manually first.";
                    try { p1.layout.layout(true); } catch (eLayout) {}
                }

                updateAmpStatus();

                var p2 = win.add("panel", undefined, "Detection Settings");
                p2.orientation = "column";
                p2.alignChildren = ["fill", "top"];
                p2.margins = [10, 18, 10, 8];
                p2.spacing = 6;

                var gMode = p2.add("group");
                gMode.alignment = ["fill", "center"];
                gMode.add("statictext", undefined, "Mode:");
                var modeDD = gMode.add("dropdownlist", undefined, ["Beat Drops (Strong peaks)", "All Beats (High sensitivity)"]);
                modeDD.selection = 0;
                modeDD.alignment = ["fill", "center"];

                var gBand = p2.add("group");
                gBand.alignment = ["fill", "center"];
                gBand.add("statictext", undefined, "Band Focus:");
                var bandDD = gBand.add("dropdownlist", undefined, ["Very Low", "Low", "Medium", "High", "Very High"]);
                bandDD.selection = 2;
                bandDD.alignment = ["fill", "center"];

                var pName = p2.add("panel", undefined, "Marker Names");
                pName.orientation = "column";
                pName.alignChildren = ["fill", "top"];
                pName.margins = [10, 15, 10, 6];
                pName.spacing = 4;

                var gN1 = pName.add("group");
                var rDef = gN1.add("radiobutton", undefined, "Default (\"Beat\")");
                rDef.value = true;

                var gN2 = pName.add("group");
                var rCus = gN2.add("radiobutton", undefined, "Custom:");
                var cusInput = gN2.add("edittext", undefined, "Drop");
                cusInput.characters = 14;
                cusInput.enabled = false;

                var gN3 = pName.add("group");
                var rSeq = gN3.add("radiobutton", undefined, "Sequential:");
                var seqInput = gN3.add("edittext", undefined, "Scene");
                seqInput.characters = 12;
                seqInput.enabled = false;

                rDef.onClick = function () { rDef.value = true; rCus.value = false; rSeq.value = false; cusInput.enabled = false; seqInput.enabled = false; };
                rCus.onClick = function () { rDef.value = false; rCus.value = true; rSeq.value = false; cusInput.enabled = true; seqInput.enabled = false; };
                rSeq.onClick = function () { rDef.value = false; rCus.value = false; rSeq.value = true; cusInput.enabled = false; seqInput.enabled = true; };

                var pColor = p2.add("panel", undefined, "Marker Colors");
                pColor.orientation = "column";
                pColor.alignChildren = ["fill", "top"];
                pColor.margins = [10, 15, 10, 6];
                pColor.spacing = 4;

                var gC1 = pColor.add("group");
                var rRand = gC1.add("radiobutton", undefined, "Random Colors");
                rRand.value = true;

                var gC2 = pColor.add("group");
                var rSing = gC2.add("radiobutton", undefined, "Single:");
                var colorNames = ["Red", "Yellow", "Aqua", "Pink", "Lavender", "Peach", "Sea Foam", "Blue", "Green", "Purple", "Orange", "Brown", "Fuchsia", "Cyan", "Sandstone", "Dark Green"];
                var singDD = gC2.add("dropdownlist", undefined, colorNames);
                singDD.selection = 2;
                singDD.enabled = false;

                var gC3 = pColor.add("group");
                var rStr = gC3.add("radiobutton", undefined, "Strength Based (Red=Strong)");

                rRand.onClick = function () { rRand.value = true; rSing.value = false; rStr.value = false; singDD.enabled = false; };
                rSing.onClick = function () { rRand.value = false; rSing.value = true; rStr.value = false; singDD.enabled = true; };
                rStr.onClick = function () { rRand.value = false; rSing.value = false; rStr.value = true; singDD.enabled = false; };

                var p3 = win.add("panel", undefined, "Actions");
                p3.orientation = "column";
                p3.alignChildren = ["fill", "top"];
                p3.margins = [10, 18, 10, 8];
                p3.spacing = 6;
                var btnGen = p3.add("button", undefined, "Generate Beat Markers");

                var gBtnRow = p3.add("group");
                gBtnRow.alignment = ["fill", "center"];
                var btnClear = gBtnRow.add("button", undefined, "Clear Markers");
                btnClear.alignment = ["fill", "center"];
                var btnClean = gBtnRow.add("button", undefined, "Remove Amp Layers");
                btnClean.alignment = ["fill", "center"];

                var st = win.add("statictext", undefined, "Create amplitude layer manually, then click Generate.", { truncate: "middle" });
                st.alignment = ["fill", "bottom"];

                btnRefresh.onClick = function () {
                    _cachedComp = null;
                    populateAudioLayers(audioDd);
                    updateAmpStatus();
                    setStatus(st, "Refreshed.");
                };

                btnGen.onClick = function () {
                    setStatus(st, "Generating...");
                    try { win.update(); } catch (eUpdate) {}
                    doGenerate({
                        audioDd: audioDd,
                        modeDD: modeDD,
                        bandDD: bandDD,
                        nameGrp: { defRadio: rDef, cusRadio: rCus, seqRadio: rSeq, cusInput: cusInput, seqInput: seqInput },
                        colorGrp: { randRadio: rRand, singRadio: rSing, strRadio: rStr, singDD: singDD },
                        st: st
                    });
                    updateAmpStatus();
                };

                btnClear.onClick = function () { doClear(audioDd, st); };
                btnClean.onClick = function () {
                    doCleanup(st);
                    updateAmpStatus();
                    populateAudioLayers(audioDd);
                };

                if (win instanceof Window) {
                    win.onClose = function () {
                        beatMarkProWin = null;
                        return true;
                    };
                    win.center();
                    win.show();
                } else {
                    win.layout.layout(true);
                }
                return win;
            }

            return buildUI(thisObj);
        }

        beatMarkProWin = ProBeatMarker(null);
    }

    function addManualMarkersAtCurrentTime(comp, layers) {
        var t = comp.time;
        var added = 0;

        if (layers && layers.length > 0) {
            for (var i = 0; i < layers.length; i++) {
                var markerProp = null;
                try { markerProp = layers[i].property("ADBE Marker"); } catch (e1) { markerProp = null; }
                if (!markerProp) continue;

                var layerMarker = new MarkerValue("MARK");
                layerMarker.comment = "MARK";
                markerProp.setValueAtTime(t, layerMarker);
                added++;
            }
        }

        if (added === 0) {
            var compMarker = new MarkerValue("MARK");
            compMarker.comment = "MARK";
            comp.markerProperty.setValueAtTime(t, compMarker);
        }
    }

    function clampLayerToBounds(layer, minT, maxT, frameDur) {
        if (!layer) return;
        if (layer.inPoint < minT) layer.inPoint = minT;
        if (layer.outPoint > maxT) layer.outPoint = maxT;
        if (layer.outPoint <= layer.inPoint) {
            layer.outPoint = Math.min(maxT, layer.inPoint + Math.max(frameDur, 0.001));
        }
    }

    function trimLayerEdgeAtTime(layer, t, isLeftEdge, frameDur, rightExclusive) {
        if (!layer) return false;
        try {
            if (layer.locked) return false;
        } catch (eLocked) {}

        var eps = 0.000001;
        var safeFrame = Math.max(frameDur || 0, 0.000001);
        // Snap CTI to the current frame start to avoid subframe trim artifacts.
        var frameIndex = Math.floor((t + eps) / safeFrame);
        var frameStart = frameIndex * safeFrame;
        var frameEnd = frameStart + safeFrame;
        var inP = layer.inPoint;
        var outP = layer.outPoint;

        // Safety: trim only when CTI is inside the layer span.
        // This prevents accidental collapse/expansion of off-range selected clips.
        if (frameStart < inP - eps || frameStart > outP + eps) return false;

        if (isLeftEdge) {
            // Left trim is inclusive: keep current frame, remove everything before it.
            if (frameStart <= inP + eps) return false;
            try {
                if (typeof layer.splitLayer === "function") {
                    var rightPart = layer.splitLayer(frameStart);
                    if (rightPart) {
                        try { layer.remove(); } catch (eRemoveL) {}
                        return true;
                    }
                }
            } catch (eSplitLeft) {}

            // Fallback for non-splittable layers.
            var maxIn = outP - safeFrame;
            var newIn = Math.min(frameStart, maxIn);
            if (Math.abs(newIn - inP) <= eps) return false;
            layer.inPoint = newIn;
            return true;
        }

        var useExclusiveRightTrim = !!rightExclusive;
        var rightCutTime = useExclusiveRightTrim ? frameStart : frameEnd;

        // Normal right trim is inclusive (keeps CTI frame).
        // Shift+click right trim is exclusive (cuts at CTI frame start).
        if (frameStart >= outP - eps) return false;
        try {
            if (typeof layer.splitLayer === "function") {
                var rightCut = layer.splitLayer(rightCutTime);
                if (rightCut) {
                    try { rightCut.remove(); } catch (eRemoveR) {}
                    return true;
                }
            }
        } catch (eSplitRight) {}

        // Fallback for non-splittable layers.
        var minOut = inP + safeFrame;
        var newOut = Math.max(minOut, rightCutTime);
        if (Math.abs(newOut - outP) <= eps) return false;
        layer.outPoint = newOut;
        return true;
    }

    function moveSelectedLayersInPointToCompStart(comp, layers) {
        if (!comp || !layers || layers.length === 0) return false;

        var commandNames = [
            "Center Selected Layers in View",
            "Center-selected layers in view",
            "Center selected layers in view",
            "Center Selection in View",
            "Center Selected Layers",
            "Center in View"
        ];

        var commandId = 0;
        for (var i = 0; i < commandNames.length; i++) {
            try {
                commandId = app.findMenuCommandId(commandNames[i]);
            } catch (eFind) {
                commandId = 0;
            }
            if (commandId) break;
        }

        try { comp.openInViewer(); } catch (eViewer) {}
        try { app.activate(); } catch (eActivate) {}
        if (commandId) {
            try {
                app.executeCommand(commandId);
                return true;
            } catch (eRun) {}
        }

        // Some AE builds do not expose the Center-in-View command through
        // findMenuCommandId. Keep the button useful with a deterministic
        // composition-center fallback instead of showing an error.
        var moved = false;
        for (var li = 0; li < layers.length; li++) {
            var layer = layers[li];
            if (!layer) continue;
            try {
                if (layer.locked) continue;
                var tr = layer.property("ADBE Transform Group");
                var posProp = tr && tr.property("ADBE Position");
                var anchorProp = tr && tr.property("ADBE Anchor Point");
                var scaleProp = tr && tr.property("ADBE Scale");
                if (!posProp || !anchorProp || !scaleProp) continue;

                var pos = posProp.value;
                var anchor = anchorProp.value;
                var scale = scaleProp.value;
                var rect = getLayerSourceSize(layer, comp);
                var centerX = rect.left + (rect.width / 2);
                var centerY = rect.top + (rect.height / 2);
                var sx = (scale && scale.length > 0) ? scale[0] / 100.0 : 1;
                var sy = (scale && scale.length > 1) ? scale[1] / 100.0 : sx;
                var target = [
                    (comp.width / 2) - ((centerX - anchor[0]) * sx),
                    (comp.height / 2) - ((centerY - anchor[1]) * sy)
                ];
                if (pos && pos.length > 2) target.push(pos[2]);
                posProp.setValue(target);
                moved = true;
            } catch (eFallbackCenter) {}
        }
        return moved;
    }

    function alignSelectedLayersEdgeToTime(comp, layers, targetTime, alignRightEdge) {
        if (!comp || !layers || layers.length === 0) return 0;
        var moved = 0;
        for (var i = 0; i < layers.length; i++) {
            var l = layers[i];
            if (!l) continue;
            try {
                if (l.locked) continue;
            } catch (eLocked) {}

            try {
                var edgeTime = alignRightEdge ? l.outPoint : l.inPoint;
                var delta = targetTime - edgeTime;
                if (Math.abs(delta) <= 0.000001) continue;
                l.startTime += delta;
                moved++;
            } catch (eMove) {}
        }
        return moved;
    }

    function returnFocusToCompViewer(comp) {
        try {
            if (comp && comp.openInViewer) comp.openInViewer();
        } catch (eViewer) {}
        try { app.activate(); } catch (eApp) {}
    }

    function removeEmptyParentFolders(folder) {
        if (!folder || !app.project || !app.project.rootFolder) return;
        var root = app.project.rootFolder;
        var current = folder;
        while (current && current !== root) {
            var count = 0;
            try { count = current.numItems || 0; } catch (e) { count = 1; }
            if (count > 0) break;

            var parent = null;
            try { parent = current.parentFolder; } catch (e2) { parent = null; }
            try { current.remove(); } catch (e3) { break; }
            current = parent;
        }
    }

    function cleanupUnusedPrecompSource(srcComp) {
        if (!srcComp) return;

        var stillUsed = false;
        try {
            var used = srcComp.usedIn;
            stillUsed = (used && used.length > 0);
        } catch (e) {
            stillUsed = true;
        }
        if (stillUsed) return;

        var parentFolder = null;
        try { parentFolder = srcComp.parentFolder; } catch (e2) { parentFolder = null; }
        try { srcComp.remove(); } catch (e3) { return; }

        removeEmptyParentFolders(parentFolder);
    }

    function copyPrecompTransformToController(preLayer, ctrl) {
        var srcTr = preLayer.property("ADBE Transform Group");
        var dstTr = ctrl.property("ADBE Transform Group");
        if (!srcTr || !dstTr) return;

        var names = [
            "ADBE Anchor Point",
            "ADBE Position",
            "ADBE Scale",
            "ADBE Rotate Z",
            "ADBE Opacity"
        ];

        for (var i = 0; i < names.length; i++) {
            var s = srcTr.property(names[i]);
            var d = dstTr.property(names[i]);
            if (!s || !d) continue;
            try { d.setValue(s.value); } catch (eVal) {}
        }

        // 3D extras if present.
        var names3d = [
            "ADBE Orientation",
            "ADBE Rotate X",
            "ADBE Rotate Y"
        ];
        for (var j = 0; j < names3d.length; j++) {
            var s3 = srcTr.property(names3d[j]);
            var d3 = dstTr.property(names3d[j]);
            if (!s3 || !d3) continue;
            try { d3.setValue(s3.value); } catch (eVal3) {}
        }
    }

    function unprecomposeLayerIntoComp(comp, preLayer) {
        if (!preLayer || !preLayer.source || !(preLayer.source instanceof CompItem)) {
            return { ok: false, reason: "Layer is not a precomp." };
        }

        // V1 guardrails to keep results predictable.
        try {
            if (preLayer.timeRemapEnabled) {
                return { ok: false, reason: "Time-remapped precomp not supported in V1." };
            }
        } catch (eTR) {}

        try {
            if (preLayer.collapseTransformation) {
                return { ok: false, reason: "Collapse Transformations precomp not supported in V1." };
            }
        } catch (eCT) {}

        var srcComp = preLayer.source;
        if (srcComp.numLayers < 1) {
            return { ok: false, reason: "Precomp is empty." };
        }

        var outerStretch = 100;
        try { outerStretch = preLayer.stretch; } catch (eS) { outerStretch = 100; }
        if (Math.abs(outerStretch - 100) > 0.0001) {
            return { ok: false, reason: "Precomp stretch must be 100% in V1." };
        }

        var preStart = preLayer.startTime;
        var preIn = preLayer.inPoint;
        var preOut = preLayer.outPoint;
        var frameDur = comp.frameDuration;

        // Controller keeps extracted layers in the exact same place as the precomp layer.
        var ctrl = comp.layers.addNull();
        ctrl.name = "UNPC_CTRL " + preLayer.name;
        ctrl.label = preLayer.label;
        ctrl.inPoint = preIn;
        ctrl.outPoint = preOut;
        ctrl.startTime = preStart;
        try { ctrl.threeDLayer = preLayer.threeDLayer; } catch (e3d) {}
        try {
            if (preLayer.parent) ctrl.parent = preLayer.parent;
        } catch (ePr) {}
        copyPrecompTransformToController(preLayer, ctrl);

        var copied = [];
        var mapBySourceIndex = {};

        // Copy top-to-bottom so final stack order matches source comp order.
        for (var i = 1; i <= srcComp.numLayers; i++) {
            var srcLayer = srcComp.layer(i);

            srcLayer.copyToComp(comp);
            var newLayer = comp.layer(1);
            newLayer.moveBefore(preLayer);

            newLayer.startTime = srcLayer.startTime + preStart;
            newLayer.inPoint = srcLayer.inPoint + preStart;
            newLayer.outPoint = srcLayer.outPoint + preStart;
            clampLayerToBounds(newLayer, preIn, preOut, frameDur);

            var parentIdx = 0;
            try {
                if (srcLayer.parent) parentIdx = srcLayer.parent.index;
            } catch (eP) { parentIdx = 0; }

            copied.push({
                srcIndex: i,
                srcParentIndex: parentIdx,
                layer: newLayer
            });
            mapBySourceIndex[i] = newLayer;
        }

        // Restore parent links for relationships that existed inside the precomp.
        for (var c = 0; c < copied.length; c++) {
            var entry = copied[c];
            if (entry.srcParentIndex > 0 && mapBySourceIndex[entry.srcParentIndex]) {
                try { entry.layer.parent = mapBySourceIndex[entry.srcParentIndex]; } catch (ePar) {}
            }
        }

        // Apply original precomp transform to top-level layers only.
        // Child layers keep their restored internal parent links.
        var topLevel = [];
        for (var p = 0; p < copied.length; p++) {
            if (copied[p].srcParentIndex <= 0 || !mapBySourceIndex[copied[p].srcParentIndex]) {
                topLevel.push(copied[p].layer);
            }
        }
        for (var t = 0; t < topLevel.length; t++) {
            try {
                topLevel[t].setParentWithJump(ctrl);
            } catch (eSetPar) {
                try { topLevel[t].parent = ctrl; } catch (eSetPar2) {}
            }
        }

        // Keep controller right above extracted set for clarity.
        try { ctrl.moveBefore(preLayer); } catch (eMv) {}

        // Bake controller transform, then remove helper to leave a clean result.
        for (var u = 0; u < topLevel.length; u++) {
            try {
                topLevel[u].setParentWithJump(null);
            } catch (eUnpar) {
                try { topLevel[u].parent = null; } catch (eUnpar2) {}
            }
        }

        var selectCount = 0;
        for (var s = 0; s < copied.length; s++) {
            try {
                copied[s].layer.selected = true;
                selectCount++;
            } catch (eSel) {}
        }
        try { ctrl.remove(); } catch (eCtrlRm) {}

        try { preLayer.remove(); } catch (eRm) {
            return { ok: false, reason: "Could not delete original precomp layer." };
        }

        cleanupUnusedPrecompSource(srcComp);

        return { ok: true, inserted: copied.length, selected: selectCount };
    }

    function unprecomposeSelectedLayers(comp) {
        var sel = comp.selectedLayers;
        if (!sel || sel.length === 0) {
            alert("Select one or more precomp layers.");
            return;
        }

        var layers = [];
        for (var i = 0; i < sel.length; i++) layers.push(sel[i]);
        layers.sort(function (a, b) { return b.index - a.index; });

        var totalInserted = 0;
        var done = 0;
        var skipped = [];

        for (var j = 0; j < layers.length; j++) {
            var res = unprecomposeLayerIntoComp(comp, layers[j]);
            if (res.ok) {
                done++;
                totalInserted += res.inserted;
            } else {
                var nm = "Layer " + layers[j].name;
                skipped.push(nm + ": " + res.reason);
            }
        }

        if (done === 0) {
            alert("UNPC: nothing unprecomposed.\n" + skipped.join("\n"));
            return;
        }

        if (skipped.length > 0) {
            alert("UNPC done for " + done + " layer(s), inserted " + totalInserted + " layer(s).\nSkipped:\n" + skipped.join("\n"));
        }
    }

    function createDefaultSettings() {
        return {
            twixtor: {
                frameRate: 23.976,
                enableCustomKeyframeAnimation: true,
                speedPercent: 100,
                addKeyframesAtStart: true,
                addKeyframesAtEnd: true,
                key14: 200,
                key23: 44,
                frameGap: 4,
                motionEstimator: 4
            },
            playheadTrim: {
                framesEachSide: 10
            },
            deleteOptions: {
                deleteMode: "Keys Only",
                position: true,
                scale: true,
                rotation: true,
                opacity: true,
                anchorPoint: true,
                effects: true,
                expression: true,
                parenting: true,
                trackMatte: true,
                timeRemap: true,
                motionTrackers: true,
                textAnimators: true,
                trackingAmount: true
            }
        };
    }

    var toolSettings = createDefaultSettings();

    function parseNumberOrDefault(s, fallback) {
        var n = parseFloat(s);
        if (isNaN(n)) return fallback;
        return n;
    }

    function clearAllKeys(prop) {
        if (!prop || !prop.canVaryOverTime || prop.numKeys === undefined) return;
        for (var k = prop.numKeys; k >= 1; k--) {
            try { prop.removeKey(k); } catch (e) {}
        }
    }

    function clearPropertyAnimation(prop, clearExpr, resetValue) {
        if (!prop) return;
        clearAllKeys(prop);
        if (resetValue !== undefined) {
            try { prop.setValue(resetValue); } catch (eSet) {}
        }
        if (clearExpr) {
            try {
                if (prop.canSetExpression) prop.expression = "";
            } catch (e) {}
        }
    }

    function collectLeafProperties(group, outArr) {
        if (!group) return;
        var isLeaf = false;
        try {
            isLeaf = (group.propertyType === PropertyType.PROPERTY);
        } catch (e) {}

        if (isLeaf) {
            outArr.push(group);
            return;
        }

        var n = 0;
        try { n = group.numProperties || 0; } catch (e2) { n = 0; }
        for (var i = 1; i <= n; i++) {
            collectLeafProperties(group.property(i), outArr);
        }
    }

    function clearExpressionsOnLayer(layer) {
        var props = [];
        collectLeafProperties(layer, props);
        for (var i = 0; i < props.length; i++) {
            try {
                if (props[i].canSetExpression) props[i].expression = "";
            } catch (e) {}
        }
    }

    function findPropertyByNameTokens(group, tokens) {
        if (!group) return null;

        var isLeaf = false;
        try {
            isLeaf = (group.propertyType === PropertyType.PROPERTY);
        } catch (e) {}

        if (isLeaf) {
            var nm = "";
            try { nm = (group.name || "").toLowerCase(); } catch (e2) { nm = ""; }
            var ok = true;
            for (var t = 0; t < tokens.length; t++) {
                if (nm.indexOf(tokens[t]) === -1) {
                    ok = false;
                    break;
                }
            }
            return ok ? group : null;
        }

        var n = 0;
        try { n = group.numProperties || 0; } catch (e3) { n = 0; }
        for (var i = 1; i <= n; i++) {
            var got = findPropertyByNameTokens(group.property(i), tokens);
            if (got) return got;
        }
        return null;
    }

    function getOrAddTwixtorEffect(layer) {
        var fx = layer.property("ADBE Effect Parade");
        if (!fx) return null;

        for (var i = 1; i <= fx.numProperties; i++) {
            var e = fx.property(i);
            if (!e) continue;
            var nm = "";
            try { nm = (e.name || "").toLowerCase(); } catch (eN) { nm = ""; }
            if (nm.indexOf("twixtor") !== -1) return e;
        }

        var candidates = ["Twixtor Pro", "Twixtor Pro 7", "Twixtor", "rsTwixtor"];
        for (var c = 0; c < candidates.length; c++) {
            try {
                var added = fx.addProperty(candidates[c]);
                if (added) return added;
            } catch (eAdd) {}
        }
        return null;
    }

    function buildFourKeyTimes(comp, layer, tw) {
        var fd = Math.max(comp.frameDuration, 0.001);
        var gap = Math.max(1, Math.round(parseNumberOrDefault(tw.frameGap, 4))) * fd;

        var t0, t1, t2, t3;
        var useStart = !!tw.addKeyframesAtStart;
        var useEnd = !!tw.addKeyframesAtEnd;

        if (useStart && useEnd) {
            t0 = layer.inPoint;
            t3 = layer.outPoint;
            t1 = t0 + gap;
            t2 = t3 - gap;

            if (t2 <= t1) {
                var span = Math.max(fd * 3, t3 - t0);
                t1 = t0 + span / 3;
                t2 = t0 + (span * 2) / 3;
            }
        } else if (useStart) {
            t0 = layer.inPoint;
            t1 = t0 + gap;
            t2 = t1 + gap;
            t3 = t2 + gap;
        } else if (useEnd) {
            t3 = layer.outPoint;
            t2 = t3 - gap;
            t1 = t2 - gap;
            t0 = t1 - gap;
        } else {
            t0 = comp.time;
            t1 = t0 + gap;
            t2 = t1 + gap;
            t3 = t2 + gap;
        }

        var times = [t0, t1, t2, t3];
        for (var i = 1; i < times.length; i++) {
            if (times[i] <= times[i - 1]) times[i] = times[i - 1] + fd;
        }
        return times;
    }

    function applyTwixtorToLayer(comp, layer, settings) {
        var tw = settings.twixtor;
        var eff = getOrAddTwixtorEffect(layer);
        if (!eff) return { ok: false, reason: "Twixtor effect not found/installed." };

        // Quality settings per RE:Vision docs + editor guides:
        // 1) Input: Frame Rate MUST match the source (the classic quality
        //    killer is a wrong frame rate - auto-detect from the layer).
        var frameRateProp = findPropertyByNameTokens(eff, ["frame", "rate"]);
        if (frameRateProp) {
            var srcFps = 0;
            try {
                if (layer.source && layer.source.frameDuration > 0) {
                    srcFps = 1 / layer.source.frameDuration;
                }
            } catch (eSrcFps) {}
            if (!(srcFps > 0)) {
                try { srcFps = 1 / Math.max(comp.frameDuration, 0.000001); } catch (eCompFps) {}
            }
            if (!(srcFps > 0)) srcFps = parseNumberOrDefault(tw.frameRate, 23.976);
            try { frameRateProp.setValue(srcFps); } catch (e1) {}
        }

        // 2) Motion Estimator: higher = better warping quality (4 = best).
        var estimatorProp = findPropertyByNameTokens(eff, ["motion", "estimator"]);
        if (estimatorProp) {
            try { estimatorProp.setValue(Math.max(1, Math.min(4, Math.round(parseNumberOrDefault(tw.motionEstimator, 4))))); } catch (eEst) {}
        }

        // 3) Speed mode + memory quality switch (only where the installed
        //    Twixtor build exposes them).
        var remapModeProp = findPropertyByNameTokens(eff, ["time", "remap", "mode"]);
        if (remapModeProp) {
            try { remapModeProp.setValue(1); } catch (eRemapMode) {}
        }
        var memoryProp = findPropertyByNameTokens(eff, ["plenty", "memory"]);
        if (memoryProp) {
            try { memoryProp.setValue(1); } catch (eMem) {}
        }

        var speedProp = findPropertyByNameTokens(eff, ["speed"]);
        if (!speedProp) return { ok: false, reason: "Could not find Twixtor speed property." };

        var speed = parseNumberOrDefault(tw.speedPercent, 100);
        var k14 = parseNumberOrDefault(tw.key14, 200);
        var k23 = parseNumberOrDefault(tw.key23, 44);

        clearAllKeys(speedProp);

        if (tw.enableCustomKeyframeAnimation) {
            var ts = buildFourKeyTimes(comp, layer, tw);
            try {
                speedProp.setValueAtTime(ts[0], k14);
                speedProp.setValueAtTime(ts[1], k23);
                speedProp.setValueAtTime(ts[2], k23);
                speedProp.setValueAtTime(ts[3], k14);

                // Ensure TWIX keys are eased (not linear) for smoother speed ramping.
                for (var kk = 1; kk <= speedProp.numKeys; kk++) {
                    try { speedProp.setInterpolationTypeAtKey(kk, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER); } catch (eItp) {}
                }
                try { applyEaseToProperty(speedProp, 75, 75, false); } catch (eEase) {}
            } catch (e2) {
                return { ok: false, reason: "Failed to set Twixtor speed keyframes." };
            }
        } else {
            try {
                speedProp.setValue(speed);
            } catch (e3) {
                return { ok: false, reason: "Failed to set Twixtor speed value." };
            }
        }

        return { ok: true };
    }

    function runTwixtorOnSelection(comp, settings) {
        var layers = getSelectedLayers(comp);
        if (!layers) return;

        var okCount = 0;
        var fail = [];
        for (var i = 0; i < layers.length; i++) {
            var r = applyTwixtorToLayer(comp, layers[i], settings);
            if (r.ok) okCount++;
            else fail.push(layers[i].name + ": " + r.reason);
        }

        if (okCount === 0) {
            alert("TWIX: nothing applied.\n" + fail.join("\n"));
            return;
        }
        if (fail.length > 0) {
            alert("TWIX applied on " + okCount + " layer(s).\nSkipped:\n" + fail.join("\n"));
        }
    }

    function deleteByOptionsOnLayer(layer, opts, comp) {
        var doReset = (opts.deleteMode === "Keys + Reset Values");

        var tr = layer.property("ADBE Transform Group");
        if (tr) {
            if (opts.anchorPoint) clearPropertyAnimation(tr.property("ADBE Anchor Point"), opts.expression);
            if (opts.position) clearPropertyAnimation(tr.property("ADBE Position"), opts.expression);

            var scProp = tr.property("ADBE Scale");
            if (opts.scale) {
                var scReset = undefined;
                if (doReset && scProp) {
                    try {
                        var scCur = scProp.value;
                        scReset = (scCur.length > 2) ? [100, 100, 100] : [100, 100];
                    } catch (eSc) { scReset = [100, 100]; }
                }
                clearPropertyAnimation(scProp, opts.expression, scReset);
            }

            if (opts.opacity) {
                clearPropertyAnimation(tr.property("ADBE Opacity"), opts.expression, doReset ? 100 : undefined);
            }

            if (opts.rotation) {
                clearPropertyAnimation(tr.property("ADBE Rotate Z"), opts.expression, doReset ? 0 : undefined);
                clearPropertyAnimation(tr.property("ADBE Orientation"), opts.expression, doReset ? [0, 0, 0] : undefined);
                clearPropertyAnimation(tr.property("ADBE Rotate X"), opts.expression, doReset ? 0 : undefined);
                clearPropertyAnimation(tr.property("ADBE Rotate Y"), opts.expression, doReset ? 0 : undefined);
            }
        }

        if (opts.effects) {
            var fx = layer.property("ADBE Effect Parade");
            if (fx) {
                for (var f = fx.numProperties; f >= 1; f--) {
                    try { fx.property(f).remove(); } catch (eFx) {}
                }
            }
        }

        if (opts.parenting) {
            try { layer.parent = null; } catch (eP) {}
        }

        if (opts.trackMatte) {
            try { layer.trackMatteType = TrackMatteType.NO_TRACK_MATTE; } catch (eTm) {}
        }

        if (opts.timeRemap) {
            try {
                if (layer.timeRemapEnabled) layer.timeRemapEnabled = false;
            } catch (eTr) {}
        }

        if (opts.motionTrackers) {
            try {
                var mts = layer.property("ADBE MTrackers");
                if (mts) {
                    for (var m = mts.numProperties; m >= 1; m--) {
                        try { mts.property(m).remove(); } catch (eMtRm) {}
                    }
                }
            } catch (eMt) {}
        }

        if (opts.textAnimators || opts.trackingAmount) {
            var txt = layer.property("ADBE Text Properties");
            if (txt) {
                if (opts.textAnimators) {
                    var anims = txt.property("ADBE Text Animators");
                    if (anims) {
                        for (var a = anims.numProperties; a >= 1; a--) {
                            try { anims.property(a).remove(); } catch (eAn) {}
                        }
                    }
                }

                if (opts.trackingAmount) {
                    try {
                        var src = txt.property("ADBE Text Document");
                        if (src) {
                            var td = src.value;
                            td.tracking = 0;
                            src.setValue(td);
                        }
                    } catch (eTk) {}
                }
            }
        }

        if (opts.expression) {
            clearExpressionsOnLayer(layer);
        }
    }

    function runDeleteBySettings(comp, settings) {
        var layers = getSelectedLayers(comp);
        if (!layers) return;
        var opts = settings.deleteOptions;

        for (var i = 0; i < layers.length; i++) {
            deleteByOptionsOnLayer(layers[i], opts, comp);
        }
    }

    function effectNameContains(effect, token) {
        if (!effect) return false;
        var n = "";
        try { n = (effect.name || "").toLowerCase(); } catch (e) { n = ""; }
        return n.indexOf(token) !== -1;
    }

    function getEffectsByToken(layer, token) {
        var out = [];
        var fx = layer.property("ADBE Effect Parade");
        if (!fx) return out;
        for (var i = 1; i <= fx.numProperties; i++) {
            var e = fx.property(i);
            if (effectNameContains(e, token)) out.push(e);
        }
        return out;
    }

    function setEffectPropByTokens(effect, tokens, value) {
        var p = findPropertyByNameTokens(effect, tokens);
        if (!p) return false;
        try {
            p.setValue(value);
            return true;
        } catch (e) {
            return false;
        }
    }

    function configureDropShadow(effect, opacityVal, softnessVal) {
        if (!effect) return;
        setEffectPropByTokens(effect, ["opacity"], opacityVal);
        setEffectPropByTokens(effect, ["direction"], 135);
        setEffectPropByTokens(effect, ["distance"], 0);
        setEffectPropByTokens(effect, ["softness"], softnessVal);
    }

    function configureDeepGlow(effect) {
        if (!effect) return;
        setEffectPropByTokens(effect, ["radius"], 500);
        setEffectPropByTokens(effect, ["exposure"], 0.2);
        setEffectPropByTokens(effect, ["source", "opacity"], 100);
    }

    function addWdlEffectsToLayer(layer) {
        var fx = layer.property("ADBE Effect Parade");
        if (!fx) return false;

        var drops = getEffectsByToken(layer, "drop shadow");
        while (drops.length < 2) {
            try {
                var d = fx.addProperty("ADBE Drop Shadow");
                if (d) drops.push(d);
                else break;
            } catch (eAddDrop) {
                break;
            }
        }

        var deep = null;
        var deepList = getEffectsByToken(layer, "deep glow");
        if (deepList.length > 0) {
            deep = deepList[0];
        } else {
            var deepCandidates = ["Deep Glow", "S_DeepGlow", "ADBE Glo2", "ADBE Glow", "Glow"];
            for (var c = 0; c < deepCandidates.length; c++) {
                try {
                    deep = fx.addProperty(deepCandidates[c]);
                    if (deep) break;
                } catch (eAddGlow) {}
            }
            if (!deep) {
                var anyGlow = getEffectsByToken(layer, "glow");
                if (anyGlow.length > 0) deep = anyGlow[0];
            }
        }

        if (drops.length > 0) configureDropShadow(drops[0], 100, 150);
        if (drops.length > 1) configureDropShadow(drops[1], 70, 225);
        if (deep) configureDeepGlow(deep);

        return (drops.length > 0 || !!deep);
    }

    function getOrCreateTrackingAmountProp(layer) {
        var txt = layer.property("ADBE Text Properties");
        if (!txt) return null;

        var anims = txt.property("ADBE Text Animators");
        if (!anims) return null;

        for (var i = 1; i <= anims.numProperties; i++) {
            var anim = anims.property(i);
            if (!anim) continue;
            var animProps = anim.property("ADBE Text Animator Properties");
            if (!animProps) continue;

            var tr = animProps.property("ADBE Text Tracking Amount");
            if (!tr) {
                tr = findPropertyByNameTokens(animProps, ["tracking", "amount"]);
            }
            if (tr) return tr;
        }

        var newAnim = null;
        try { newAnim = anims.addProperty("ADBE Text Animator"); } catch (eNew) { newAnim = null; }
        if (!newAnim) return null;
        try { newAnim.name = "TRCK Animator"; } catch (eNm) {}

        var newAnimProps = newAnim.property("ADBE Text Animator Properties");
        if (!newAnimProps) return null;

        var trackProp = null;
        try { trackProp = newAnimProps.addProperty("ADBE Text Tracking Amount"); } catch (eAdd) { trackProp = null; }
        if (!trackProp) trackProp = findPropertyByNameTokens(newAnimProps, ["tracking", "amount"]);
        return trackProp;
    }

    function applyTrackingOnTextLayer(comp, layer, startVal, endVal, frameGap) {
        var trackProp = getOrCreateTrackingAmountProp(layer);
        if (!trackProp) return false;

        var fd = Math.max(comp.frameDuration, 0.001);
        var gapFrames = Math.max(1, Math.round(frameGap));
        var t0 = comp.time;
        var t1 = t0 + gapFrames * fd;

        try {
            clearAllKeys(trackProp);
            trackProp.setValueAtTime(t0, startVal);
            trackProp.setValueAtTime(t1, endVal);

            for (var kk = 1; kk <= trackProp.numKeys; kk++) {
                try { trackProp.setInterpolationTypeAtKey(kk, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR); } catch (eItp) {}
            }
        } catch (e) {
            return false;
        }

        return true;
    }

    var dropifyWindowRef = null;
    var dropifyList = null;
    var dropifySearchEditRef = null;
    var mp3WindowRef = null;
    var flacWindowRef = null;
    var exportWindowRef = null;
    var fastPasteWindowRef = null;

    function openMP3Window() {
        if (mp3WindowRef) {
            try { mp3WindowRef.show(); } catch (eShow) {}
            try { mp3WindowRef.active = true; } catch (eActive) {}
            return;
        }

        var w = new Window("palette", "MP3 Tools", undefined);
        w.orientation = "column";
        w.alignChildren = ["fill", "top"];
        w.margins = 10;
        w.spacing = 6;

        var info = w.add("statictext", undefined, "Select video layer(s), then convert.");
        info.alignment = ["fill", "top"];

        var ffInfo = w.add("statictext", undefined, "FFmpeg:");
        ffInfo.alignment = ["fill", "top"];

        var ffPathText = w.add("statictext", undefined, "Detecting...");
        ffPathText.alignment = ["fill", "top"];
        ffPathText.helpTip = "Current FFmpeg executable path";
        var ffShowFullPath = false;
        var ffCurrentPath = "";

        function shortenPathMiddle(pathValue, maxLen) {
            var p = String(pathValue || "");
            var m = Math.max(24, maxLen || 60);
            if (p.length <= m) return p;
            var keep = Math.floor((m - 3) / 2);
            return p.substring(0, keep) + "..." + p.substring(p.length - keep);
        }

        var ffFullPathBox = w.add("edittext", undefined, "", { multiline: true });
        ffFullPathBox.preferredSize = [440, 56];
        ffFullPathBox.visible = false;

        function refreshFFmpegPathText(pathValue) {
            var p = trimString(pathValue || "");
            ffCurrentPath = p;
            if (!p) {
                ffPathText.text = "Not set";
                ffPathText.helpTip = "FFmpeg path not found. Use Auto Detect or Browse.";
                ffFullPathBox.text = "";
                ffFullPathBox.visible = false;
                return;
            }
            ffPathText.text = ffShowFullPath ? p : shortenPathMiddle(p, 66);
            ffPathText.helpTip = p;
            ffFullPathBox.text = p;
            ffFullPathBox.visible = ffShowFullPath;
        }

        var ffRow = w.add("group");
        ffRow.orientation = "row";
        ffRow.alignChildren = ["left", "center"];
        ffRow.spacing = 6;

        var autoBtn = ffRow.add("button", undefined, "Auto Detect");
        autoBtn.preferredSize = [94, 22];
        autoBtn.onClick = function () {
            var found = resolveFFmpegExecutable();
            refreshFFmpegPathText(found || "");
        };

        var browseBtn = ffRow.add("button", undefined, "Browse...");
        browseBtn.preferredSize = [80, 22];
        browseBtn.onClick = function () {
            var f = File.openDialog("Select ffmpeg.exe", "Executable:*.exe");
            if (!f) return;
            var chosen = trimString(f.fsName || "");
            if (!verifyFFmpegBinary(chosen)) {
                alert("Please choose a valid ffmpeg.exe file.");
                return;
            }
            mp3FfmpegPathCache = chosen;
            saveFFmpegPath(chosen);
            refreshFFmpegPathText(chosen);
        };

        var pathToggleBtn = ffRow.add("button", undefined, "Show Path");
        pathToggleBtn.preferredSize = [80, 22];
        pathToggleBtn.onClick = function () {
            ffShowFullPath = !ffShowFullPath;
            pathToggleBtn.text = ffShowFullPath ? "Hide Path" : "Show Path";
            refreshFFmpegPathText(ffCurrentPath);
            try { w.layout.layout(true); } catch (eLayout) {}
            try { w.update(); } catch (eUpdate) {}
        };

        var statusText = w.add("statictext", undefined, "MP3: Ready");
        statusText.alignment = ["fill", "top"];

        var row = w.add("group");
        row.orientation = "row";
        row.alignChildren = ["left", "center"];
        row.spacing = 6;

        var runBtn = row.add("button", undefined, "Convert Selected");
        runBtn.preferredSize = [140, 24];
        runBtn.onClick = function () {
            convertSelectedLayersToMP3(statusText);
        };

        var closeBtn = row.add("button", undefined, "Close");
        closeBtn.preferredSize = [70, 24];
        closeBtn.onClick = function () {
            try { w.close(); } catch (eClose) {}
        };

        w.onClose = function () {
            mp3WindowRef = null;
        };

        refreshFFmpegPathText(resolveFFmpegExecutable() || getSavedFFmpegPath());

        try { w.center(); } catch (eCenter) {}
        mp3WindowRef = w;
        w.show();
    }

    function openFLACWindow() {
        if (flacWindowRef) {
            try { flacWindowRef.show(); } catch (eShowFlac) {}
            try { flacWindowRef.active = true; } catch (eActiveFlac) {}
            return;
        }

        var selectedFiles = [];
        var w = new Window("palette", "FLAC → WAV", undefined);
        w.orientation = "column";
        w.alignChildren = ["fill", "top"];
        w.margins = 10;
        w.spacing = 7;

        var info = w.add(
            "statictext",
            undefined,
            "Convert FLAC to lossless 24-bit / 48 kHz WAV for After Effects."
        );
        info.alignment = ["fill", "top"];

        var fileStatus = w.add("statictext", undefined, "No FLAC files selected.");
        fileStatus.alignment = ["fill", "top"];

        function refreshSelectedFLACStatus(sourceLabel) {
            fileStatus.text = selectedFiles.length > 0 ?
                selectedFiles.length + " FLAC file(s) selected" +
                    (sourceLabel ? " from " + sourceLabel + "." : ".") :
                "No valid FLAC files selected.";
            fileStatus.helpTip = selectedFiles.length > 0 ?
                selectedFiles[0].parent.fsName :
                "";
            try { w.layout.layout(true); } catch (eFlacFileLayout) {}
            try { w.update(); } catch (eFlacFileUpdate) {}
        }

        var sourceButtons = w.add("group");
        sourceButtons.orientation = "row";
        sourceButtons.alignChildren = ["left", "center"];
        sourceButtons.spacing = 6;

        var chooseBtn = sourceButtons.add("button", undefined, "Browse Directory...");
        chooseBtn.preferredSize = [135, 24];
        chooseBtn.helpTip = "Choose one or multiple FLAC files directly from disk.";
        chooseBtn.onClick = function () {
            var chosen = File.openDialog(
                "Choose one or more FLAC files",
                "FLAC Audio:*.flac",
                true
            );
            if (!chosen) return;

            selectedFiles = chosen instanceof Array ? chosen : [chosen];
            var validFiles = [];
            for (var i = 0; i < selectedFiles.length; i++) {
                if (selectedFiles[i] instanceof File &&
                    selectedFiles[i].exists &&
                    /\.flac$/i.test(selectedFiles[i].name)) {
                    validFiles.push(selectedFiles[i]);
                }
            }
            selectedFiles = validFiles;
            refreshSelectedFLACStatus("directory");
        };

        var projectBtn = sourceButtons.add("button", undefined, "Use Project Selection");
        projectBtn.preferredSize = [145, 24];
        projectBtn.helpTip = "Use selected FLAC footage in the Project panel or selected FLAC layers in the active composition.";
        projectBtn.onClick = function () {
            selectedFiles = collectSelectedProjectFLACFiles();
            if (selectedFiles.length === 0) {
                refreshSelectedFLACStatus("");
                alert(
                    "No selected FLAC footage was found in the Project panel or active composition.\n\n" +
                    "If this After Effects version cannot import FLAC, use Browse Directory instead."
                );
                return;
            }
            refreshSelectedFLACStatus("project selection");
        };

        var statusText = w.add("statictext", undefined, "FLAC: Ready");
        statusText.alignment = ["fill", "top"];

        var actions = w.add("group");
        actions.orientation = "row";
        actions.alignChildren = ["left", "center"];
        actions.spacing = 6;

        var importBtn = actions.add("button", undefined, "Convert + Import");
        importBtn.preferredSize = [125, 24];
        importBtn.helpTip = "Create WAV files beside the FLAC files and import them into Converted WAV.";
        importBtn.onClick = function () {
            convertFLACFilesToWAV(selectedFiles, false, statusText);
        };

        var addBtn = actions.add("button", undefined, "Convert + Add to Comp");
        addBtn.preferredSize = [155, 24];
        addBtn.helpTip = "Convert and import, then add the WAV layers to the active composition at the playhead.";
        addBtn.onClick = function () {
            convertFLACFilesToWAV(selectedFiles, true, statusText);
        };

        var closeBtn = actions.add("button", undefined, "Close");
        closeBtn.preferredSize = [65, 24];
        closeBtn.onClick = function () {
            try { w.close(); } catch (eCloseFlac) {}
        };

        w.onClose = function () {
            flacWindowRef = null;
        };

        try { w.center(); } catch (eCenterFlac) {}
        flacWindowRef = w;
        w.show();
    }

    function getQuickToolsDownloadsFolder() {
        var candidates = [];
        try {
            var userProfile = trimString($.getenv("USERPROFILE") || "");
            if (userProfile) candidates.push(userProfile + "\\Downloads");
        } catch (eProfile) {}
        try {
            if (Folder.myDocuments && Folder.myDocuments.exists) {
                candidates.push(Folder.myDocuments.fsName + "/Downloads");
                candidates.push(Folder.myDocuments.fsName);
            }
        } catch (eDocuments) {}

        for (var i = 0; i < candidates.length; i++) {
            try {
                var folder = new Folder(candidates[i]);
                if (folder.exists) return folder.fsName;
            } catch (eFolder) {}
        }
        return Folder.temp.fsName;
    }

    function escapeFFmpegSubtitlePath(pathValue) {
        return String(pathValue || "")
            .replace(/\\/g, "/")
            .replace(/:/g, "\\:")
            .replace(/'/g, "\\'");
    }

    function renderCompositionForFFmpeg(comp, tempFile, setStatus) {
        if (!comp || !tempFile) return false;

        var rq = null;
        var rqItem = null;
        var previousRenderStates = [];
        try {
            rq = app.project.renderQueue;
            for (var i = 1; i <= rq.numItems; i++) {
                var existingItem = rq.item(i);
                var previousState = { item: existingItem, render: false, canRestore: true };
                try { previousState.render = existingItem.render; } catch (eReadExistingRender) {}
                previousRenderStates.push(previousState);
                // AE 2024 rejects changes to the render attribute when an
                // existing queue item is RENDERING, STOPPED, or DONE. Those
                // items can safely remain untouched while the temporary item
                // is rendered.
                try {
                    existingItem.render = false;
                } catch (eDisableExistingRender) {
                    previousState.canRestore = false;
                }
            }

            rqItem = rq.items.add(comp);
            rqItem.render = true;
            try { rqItem.outputModule(1).applyTemplate("Lossless"); } catch (eTemplate) {}
            rqItem.outputModule(1).file = tempFile;

            if (setStatus) setStatus("Rendering composition with effects...");
            rq.render();
            return hasNonEmptyFile(tempFile.fsName);
        } catch (eRender) {
            return false;
        } finally {
            for (var r = 0; r < previousRenderStates.length; r++) {
                try {
                    if (previousRenderStates[r].canRestore) {
                        previousRenderStates[r].item.render = previousRenderStates[r].render;
                    }
                } catch (eRestoreRender) {}
            }
            if (rqItem) {
                try { rqItem.remove(); } catch (eRemoveRQ) {}
            }
        }
    }

    function openFFmpegExportWindow() {
        if (exportWindowRef) {
            try {
                exportWindowRef.show();
                exportWindowRef.active = true;
                return;
            } catch (eReuse) {
                exportWindowRef = null;
            }
        }

        if (!app.project) {
            alert("Open a project first.");
            return;
        }

        var comp = app.project.activeItem;
        if (!comp || !(comp instanceof CompItem)) {
            alert("Select an active composition first.");
            return;
        }

        var w = new Window("palette", "Quick Export");
        w.orientation = "column";
        w.alignChildren = ["fill", "top"];
        w.margins = 10;
        w.spacing = 7;

        var title = w.add("statictext", undefined, "Export composition or video with FFmpeg");
        title.alignment = ["fill", "top"];

        var sourceRow = w.add("group");
        sourceRow.orientation = "row";
        sourceRow.alignChildren = ["left", "center"];
        sourceRow.spacing = 6;
        sourceRow.add("statictext", undefined, "Source:");
        var sourceDd = sourceRow.add("dropdownlist", undefined, [
            "Active Composition (with effects)",
            "Selected video layer source"
        ]);
        sourceDd.preferredSize = [230, 22];
        sourceDd.selection = 0;

        var sourceText = w.add("statictext", undefined, "", { truncate: "middle" });
        sourceText.alignment = ["fill", "top"];
        sourceText.helpTip = "The active composition is rendered with its layers and effects.";

        var presetRow = w.add("group");
        presetRow.orientation = "row";
        presetRow.alignChildren = ["left", "center"];
        presetRow.spacing = 6;
        presetRow.add("statictext", undefined, "Preset:");
        var presetDd = presetRow.add("dropdownlist", undefined, [
            "Custom", "YouTube 1080p", "YouTube 4K", "Social Vertical",
            "Tablet Balanced", "Small File", "High Quality"
        ]);
        presetDd.preferredSize = [165, 22];
        presetDd.selection = 0;

        var formatRow = w.add("group");
        formatRow.orientation = "row";
        formatRow.alignChildren = ["left", "center"];
        formatRow.spacing = 6;
        formatRow.add("statictext", undefined, "Format:");
        var formatDd = formatRow.add("dropdownlist", undefined, [
            "H.264 MP4", "HEVC/H.265 MP4", "AV1 MP4", "AV1 WebM",
            "MP3 audio", "WAV audio"
        ]);
        formatDd.preferredSize = [150, 22];
        formatDd.selection = 0;
        var codecIndicator = formatRow.add("statictext", undefined, "Encoder: libx264");
        codecIndicator.preferredSize = [135, 22];
        codecIndicator.helpTip = "Remembered codec is determined by the selected format.";

        var qualityRow = w.add("group");
        qualityRow.orientation = "row";
        qualityRow.alignChildren = ["left", "center"];
        qualityRow.spacing = 6;
        qualityRow.add("statictext", undefined, "Quality:");
        var qualityDd = qualityRow.add("dropdownlist", undefined, [
            "Small file", "Balanced", "High quality"
        ]);
        qualityDd.preferredSize = [105, 22];
        qualityDd.selection = 1;

        var rateControlRow = w.add("group");
        rateControlRow.orientation = "row";
        rateControlRow.alignChildren = ["left", "center"];
        rateControlRow.spacing = 6;
        rateControlRow.add("statictext", undefined, "Rate control:");
        var rateControlDd = rateControlRow.add("dropdownlist", undefined, [
            "Target bitrate", "CRF quality"
        ]);
        rateControlDd.preferredSize = [105, 22];
        rateControlDd.selection = 0;

        var resolutionRow = w.add("group");
        resolutionRow.orientation = "row";
        resolutionRow.alignChildren = ["left", "center"];
        resolutionRow.spacing = 6;
        resolutionRow.add("statictext", undefined, "Resolution:");
        var resolutionDd = resolutionRow.add("dropdownlist", undefined, [
            "Same as composition", "720p", "1080p", "1440p", "4K", "Vertical 1080x1920"
        ]);
        resolutionDd.preferredSize = [165, 22];
        resolutionDd.selection = 0;

        var fpsRow = w.add("group");
        fpsRow.orientation = "row";
        fpsRow.alignChildren = ["left", "center"];
        fpsRow.spacing = 6;
        fpsRow.add("statictext", undefined, "Frame rate:");
        var fpsDd = fpsRow.add("dropdownlist", undefined, [
            "Same as composition", "24 fps", "25 fps", "30 fps", "50 fps", "60 fps"
        ]);
        fpsDd.preferredSize = [165, 22];
        fpsDd.selection = 0;

        var videoRow = w.add("group");
        videoRow.orientation = "row";
        videoRow.alignChildren = ["left", "center"];
        videoRow.spacing = 6;
        videoRow.add("statictext", undefined, "Video bitrate:");
        var videoBitrateDd = videoRow.add("dropdownlist", undefined, [
            "5 Mbps", "8 Mbps", "10 Mbps", "12 Mbps", "15 Mbps",
            "20 Mbps", "25 Mbps", "30 Mbps", "40 Mbps", "50 Mbps", "Custom"
        ]);
        videoBitrateDd.preferredSize = [105, 22];
        videoBitrateDd.selection = 5;
        var videoBitrateValues = [5000, 8000, 10000, 12000, 15000, 20000, 25000, 30000, 40000, 50000];
        var videoCustomEdit = videoRow.add("edittext", undefined, "8000");
        videoCustomEdit.characters = 7;
        videoCustomEdit.visible = false;
        videoRow.add("statictext", undefined, "kbps");
        var videoQualityIndicator = videoRow.add("statictext", undefined, "Balanced");
        videoQualityIndicator.helpTip = "Approximate visual-quality indicator for the selected bitrate";
        videoQualityIndicator.preferredSize = [92, 22];

        var audioRow = w.add("group");
        audioRow.orientation = "row";
        audioRow.alignChildren = ["left", "center"];
        audioRow.spacing = 6;
        audioRow.add("statictext", undefined, "Audio bitrate:");
        var audioBitrateDd = audioRow.add("dropdownlist", undefined, [
            "96 kbps", "128 kbps", "160 kbps", "192 kbps",
            "256 kbps", "320 kbps", "Custom"
        ]);
        audioBitrateDd.preferredSize = [105, 22];
        audioBitrateDd.selection = 3;
        var audioBitrateValues = [96, 128, 160, 192, 256, 320];
        var audioCustomEdit = audioRow.add("edittext", undefined, "192");
        audioCustomEdit.characters = 7;
        audioCustomEdit.visible = false;
        audioRow.add("statictext", undefined, "kbps");

        var additionalCb = w.add("checkbox", undefined, "Additional options");
        additionalCb.value = false;

        var subtitleRow = w.add("group");
        subtitleRow.orientation = "row";
        subtitleRow.alignChildren = ["left", "center"];
        subtitleRow.spacing = 6;
        var subtitleCb = subtitleRow.add("checkbox", undefined, "Burn SRT subtitles");
        var subtitleBtn = subtitleRow.add("button", undefined, "Choose SRT...");
        subtitleBtn.preferredSize = [95, 22];
        var subtitleText = subtitleRow.add("statictext", undefined, "No subtitle file", { truncate: "middle" });
        subtitleText.preferredSize = [170, 22];
        subtitleCb.enabled = false;
        subtitleBtn.enabled = false;

        var outputRow = w.add("group");
        outputRow.orientation = "row";
        outputRow.alignChildren = ["left", "center"];
        outputRow.spacing = 6;
        outputRow.add("statictext", undefined, "Location:");
        var outputEdit = outputRow.add("edittext", undefined, "");
        outputEdit.preferredSize = [290, 22];
        outputEdit.helpTip = "Default location is your Downloads folder";
        var browseOutputBtn = outputRow.add("button", undefined, "Browse...");
        browseOutputBtn.preferredSize = [72, 22];

        var statusText = w.add("statictext", undefined, "Ready");
        statusText.alignment = ["fill", "top"];
        statusText.helpTip = "Export status";

        var bottomRow = w.add("group");
        bottomRow.orientation = "row";
        bottomRow.alignChildren = ["left", "center"];
        bottomRow.spacing = 6;
        var exportBtn = bottomRow.add("button", undefined, "Export");
        exportBtn.preferredSize = [110, 25];
        var exportFfmpegDiagBtn = bottomRow.add("button", undefined, "FFM");
        exportFfmpegDiagBtn.preferredSize = [55, 25];
        exportFfmpegDiagBtn.helpTip = "Check FFmpeg path, version, and encoder availability";
        var closeBtn = bottomRow.add("button", undefined, "Close");
        closeBtn.preferredSize = [70, 25];

        var selectedSubtitleFile = null;
        var outputWasChosen = false;
        var applyingPreset = false;
        var exportSettingsSection = "QuickToolsExport";

        function saveExportSetting(key, value) {
            try { app.settings.saveSetting(exportSettingsSection, key, String(value)); } catch (eSaveSetting) {}
        }

        function readExportSetting(key, fallback) {
            try {
                if (app.settings.haveSetting(exportSettingsSection, key)) {
                    return app.settings.getSetting(exportSettingsSection, key);
                }
            } catch (eReadSetting) {}
            return fallback;
        }

        function getSavedExportFolder() {
            var saved = trimString(readExportSetting("outputFolder", ""));
            if (saved) {
                try {
                    var savedFolder = new Folder(saved);
                    if (savedFolder.exists) return savedFolder.fsName;
                } catch (eSavedFolder) {}
            }
            return getQuickToolsDownloadsFolder();
        }

        function rememberOutputFolder(pathValue) {
            try {
                var outputFile = new File(String(pathValue || ""));
                if (outputFile.parent && outputFile.parent.exists) {
                    saveExportSetting("outputFolder", outputFile.parent.fsName);
                }
            } catch (eRememberFolder) {}
        }

        function saveExportUiState() {
            saveExportSetting("source", sourceDd.selection ? sourceDd.selection.index : 0);
            saveExportSetting("preset", presetDd.selection ? presetDd.selection.index : 0);
            saveExportSetting("format", formatDd.selection ? formatDd.selection.index : 0);
            saveExportSetting("quality", qualityDd.selection ? qualityDd.selection.index : 1);
            saveExportSetting("rateControl", rateControlDd.selection ? rateControlDd.selection.index : 0);
            saveExportSetting("resolution", resolutionDd.selection ? resolutionDd.selection.index : 0);
            saveExportSetting("fps", fpsDd.selection ? fpsDd.selection.index : 0);
            saveExportSetting("videoBitrate", videoBitrateDd.selection ? videoBitrateDd.selection.index : 5);
            saveExportSetting("videoCustom", videoCustomEdit.text);
            saveExportSetting("videoBitrateValue", getBitrateValue(videoBitrateDd, videoCustomEdit, videoBitrateValues));
            saveExportSetting("audioBitrate", audioBitrateDd.selection ? audioBitrateDd.selection.index : 3);
            saveExportSetting("audioCustom", audioCustomEdit.text);
            saveExportSetting("audioBitrateValue", getBitrateValue(audioBitrateDd, audioCustomEdit, audioBitrateValues));
            saveExportSetting("additional", additionalCb.value ? 1 : 0);
        }

        function loadExportUiState() {
            function savedIndex(key, fallback, dropdown) {
                var value = parseInt(readExportSetting(key, fallback), 10);
                if (isNaN(value) || value < 0 || value >= dropdown.items.length) value = fallback;
                dropdown.selection = value;
            }

            savedIndex("source", 0, sourceDd);
            savedIndex("format", 0, formatDd);
            savedIndex("quality", 1, qualityDd);
            savedIndex("rateControl", 0, rateControlDd);
            savedIndex("resolution", 0, resolutionDd);
            savedIndex("fps", 0, fpsDd);
            savedIndex("videoBitrate", 5, videoBitrateDd);
            savedIndex("audioBitrate", 3, audioBitrateDd);
            videoCustomEdit.text = readExportSetting("videoCustom", videoCustomEdit.text);
            audioCustomEdit.text = readExportSetting("audioCustom", audioCustomEdit.text);
            additionalCb.value = readExportSetting("additional", "0") === "1";

            var savedPreset = parseInt(readExportSetting("preset", 0), 10);
            if (isNaN(savedPreset) || savedPreset < 0 || savedPreset >= presetDd.items.length) savedPreset = 0;
            presetDd.selection = savedPreset;
            if (savedPreset > 0 && presetDd.onChange) {
                presetDd.onChange();
            }
        }

        outputEdit.onChanging = function () {
            outputWasChosen = true;
        };
        outputEdit.onChange = function () {
            outputWasChosen = true;
            rememberOutputFolder(outputEdit.text);
        };

        function getSelectedFormat() {
            if (!formatDd.selection) return "mp4";
            var formatIndex = formatDd.selection.index;
            if (formatIndex === 1) return "hevc_mp4";
            if (formatIndex === 2) return "av1_mp4";
            if (formatIndex === 3) return "av1_webm";
            if (formatIndex === 4) return "mp3";
            if (formatIndex === 5) return "wav";
            return "mp4";
        }

        function getSelectedEncoderName() {
            var format = getSelectedFormat();
            if (format === "hevc_mp4") return "libx265";
            if (format === "av1_mp4" || format === "av1_webm") return "libsvtav1";
            if (format === "mp3") return "libmp3lame";
            if (format === "wav") return "pcm_s16le";
            return "libx264";
        }

        function getFormatExtension() {
            var format = getSelectedFormat();
            if (format === "mp3") return "mp3";
            if (format === "wav") return "wav";
            if (format === "av1_webm") return "webm";
            return "mp4";
        }

        function isAudioOnlyFormat() {
            var format = getSelectedFormat();
            return format === "mp3" || format === "wav";
        }

        function getQualityName() {
            if (!qualityDd.selection || qualityDd.selection.index === 1) return "balanced";
            return qualityDd.selection.index === 0 ? "small" : "high";
        }

        function getScaleFilter() {
            if (!resolutionDd.selection || resolutionDd.selection.index === 0) return "";
            var idx = resolutionDd.selection.index;
            if (idx === 1) return "scale=1280:-2";
            if (idx === 2) return "scale=1920:-2";
            if (idx === 3) return "scale=2560:-2";
            if (idx === 4) return "scale=3840:-2";
            if (idx === 5) return "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2";
            return "";
        }

        function getFrameRateValue() {
            if (!fpsDd.selection || fpsDd.selection.index === 0) return 0;
            return [0, 24, 25, 30, 50, 60][fpsDd.selection.index] || 0;
        }

        function setDropdownIndex(dropdown, index) {
            if (dropdown && dropdown.items && index >= 0 && index < dropdown.items.length) {
                dropdown.selection = index;
            }
        }

        function isCompositionSource() {
            return !sourceDd.selection || sourceDd.selection.index === 0;
        }

        function getBitrateValue(dropdown, customEdit, values) {
            if (dropdown.selection && dropdown.selection.index === values.length) {
                return parseInt(customEdit.text, 10);
            }
            var index = dropdown.selection ? dropdown.selection.index : 0;
            return values[index] || 0;
        }

        function updateVideoQualityIndicator() {
            if (isAudioOnlyFormat()) {
                videoQualityIndicator.text = "Audio only";
                return;
            }

            var qualityName = getQualityName();
            if (rateControlDd.selection && rateControlDd.selection.index === 1) {
                var crfLabel = qualityName === "small" ? "CRF 28" :
                    (qualityName === "high" ? "CRF 18" : "CRF 23");
                if (getSelectedFormat() === "av1_mp4" || getSelectedFormat() === "av1_webm") {
                    crfLabel = qualityName === "small" ? "CRF 34" :
                        (qualityName === "high" ? "CRF 24" : "CRF 30");
                }
                videoQualityIndicator.text = "Quality · " + crfLabel;
                return;
            }

            var kbps = getBitrateValue(videoBitrateDd, videoCustomEdit, videoBitrateValues);
            if (!(kbps > 0)) {
                videoQualityIndicator.text = "Set bitrate";
                return;
            }

            var resolutionIndex = resolutionDd.selection ? resolutionDd.selection.index : 0;
            var resolutionFactor = resolutionIndex === 1 ? 0.65 :
                (resolutionIndex === 3 ? 1.6 :
                (resolutionIndex === 4 ? 3.2 :
                (resolutionIndex === 5 ? 1.2 : 1.0)));
            var normalized = kbps / resolutionFactor;
            if (normalized < 7000) videoQualityIndicator.text = "Basic";
            else if (normalized < 11000) videoQualityIndicator.text = "Good";
            else if (normalized < 18000) videoQualityIndicator.text = "Balanced";
            else if (normalized < 28000) videoQualityIndicator.text = "High";
            else videoQualityIndicator.text = "Very high";
        }

        function getDefaultOutputPath() {
            var baseName = "QuickTools_Export";
            if (isCompositionSource()) {
                try { baseName = String(comp.name || baseName); } catch (eCompBase) {}
            } else {
                var targets = collectSelectedVideoSources(comp);
                if (targets && targets.length > 0) {
                    try {
                        baseName = String(targets[0].name || baseName).replace(/\.[^\.]+$/, "");
                    } catch (eBase) {}
                }
            }
            return getSavedExportFolder() + "/" + baseName + "_export." + getFormatExtension();
        }

        function refreshSourceText() {
            if (isCompositionSource()) {
                sourceText.text = "Source: " + comp.name + " (layers and effects included)";
            } else {
                var targets = collectSelectedVideoSources(comp);
                if (targets && targets.length > 0) {
                    try {
                        sourceText.text = "Source: " + targets[0].name +
                            (targets.length > 1 ? "  (first of " + targets.length + " selected sources)" : "");
                    } catch (eSource) {
                        sourceText.text = "Source: selected video";
                    }
                } else {
                    sourceText.text = "Source: no selected video layer";
                }
            }
            if (!outputWasChosen) outputEdit.text = getDefaultOutputPath();
        }

        function refreshBitrateUi() {
            videoCustomEdit.visible = !!videoBitrateDd.selection &&
                videoBitrateDd.selection.index === videoBitrateDd.items.length - 1;
            audioCustomEdit.visible = !!audioBitrateDd.selection &&
                audioBitrateDd.selection.index === audioBitrateDd.items.length - 1;
            updateVideoQualityIndicator();
            try { w.layout.layout(true); } catch (eLayoutBitrate) {}
        }

        function refreshRateControlVisibility() {
            var isAudioOnly = isAudioOnlyFormat();
            var isAv1 = getSelectedFormat() === "av1_mp4" || getSelectedFormat() === "av1_webm";
            var useCrf = !isAudioOnly && (isAv1 ||
                (rateControlDd.selection && rateControlDd.selection.index === 1));

            // Keep the two quality workflows visually exclusive:
            // CRF shows Quality; Target bitrate shows Video bitrate.
            qualityRow.visible = useCrf;
            videoRow.visible = !isAudioOnly && !useCrf;
            rateControlRow.visible = !isAudioOnly;
            codecIndicator.text = "Encoder: " + getSelectedEncoderName();
        }

        function refreshFormatUi() {
            var isAudioOnly = isAudioOnlyFormat();
            var isAv1 = getSelectedFormat() === "av1_mp4" || getSelectedFormat() === "av1_webm";
            videoBitrateDd.enabled = !isAudioOnly;
            videoCustomEdit.enabled = !isAudioOnly;
            videoRow.enabled = !isAudioOnly;
            qualityDd.enabled = !isAudioOnly;
            rateControlDd.enabled = !isAudioOnly && !isAv1;
            resolutionRow.enabled = !isAudioOnly;
            fpsRow.enabled = !isAudioOnly;
            subtitleRow.visible = !isAudioOnly && !!additionalCb.value;
            subtitleCb.enabled = !isAudioOnly && !!additionalCb.value;
            subtitleBtn.enabled = !isAudioOnly && !!additionalCb.value && !!subtitleCb.value;
            if (isAudioOnly) subtitleCb.value = false;
            refreshBitrateUi();
            refreshRateControlVisibility();
            refreshSourceText();
            updateVideoQualityIndicator();
            try { w.layout.layout(true); } catch (eLayoutFormat) {}
        }

        function setStatus(text) {
            statusText.text = String(text || "");
            try { w.update(); } catch (eUpdateStatus) {}
        }

        function chooseOutputFile() {
            var ext = getFormatExtension();
            var filter = ext === "mp3" ? "MP3:*.mp3" : (ext === "mov" ? "MOV:*.mov" : "MP4:*.mp4");
            var chosen = null;
            try {
                chosen = new File(getDefaultOutputPath()).saveDlg("Choose export location", filter);
            } catch (eSaveDlg) {
                try { chosen = File.saveDialog("Choose export location", filter); } catch (eSaveFallback) {}
            }
            if (!chosen) return;

            var chosenPath = String(chosen.fsName || "");
            if (getFileExtensionLower(chosenPath) !== ext) chosenPath += "." + ext;
            outputEdit.text = chosenPath;
            outputWasChosen = true;
            rememberOutputFolder(chosenPath);
        }

        function buildExportCommand(
            ffmpegPath,
            inputPath,
            outputPath,
            format,
            videoKbps,
            audioKbps,
            subtitleFile,
            scaleFilter,
            frameRate,
            qualityName,
            rateControl
        ) {
            var command = 'cmd.exe /c ""' + ffmpegPath + '" -y -i "' + inputPath + '" ';
            if (format === "mp3") {
                command += '-map 0:a:0? -vn -sn -dn -c:a libmp3lame -b:a ' + audioKbps + 'k ';
            } else if (format === "wav") {
                command += '-map 0:a:0? -vn -sn -dn -c:a pcm_s16le ';
            } else {
                var isHevc = (format === "hevc_mp4");
                var isAv1 = (format === "av1_mp4" || format === "av1_webm");
                var videoCodec = isAv1 ? "libsvtav1" : (isHevc ? "libx265" : "libx264");
                var audioCodec = format === "av1_webm" ? "libopus" : "aac";
                command += '-map 0:v:0 -map 0:a? -c:v ' + videoCodec + ' ';
                if (isAv1) {
                    var crf = qualityName === "small" ? 34 : (qualityName === "high" ? 24 : 30);
                    command += '-crf ' + crf + ' -preset 8 ';
                } else if (rateControl === "crf") {
                    var standardCrf = qualityName === "small" ? 28 : (qualityName === "high" ? 18 : 23);
                    command += '-crf ' + standardCrf + ' -preset medium ';
                } else {
                    command += '-b:v ' + videoKbps + 'k -preset medium ';
                }
                command += '-pix_fmt yuv420p -c:a ' + audioCodec + ' -b:a ' + audioKbps + 'k -shortest ';
                if (isHevc) command += '-tag:v hvc1 ';
                if (scaleFilter || subtitleFile) {
                    var filters = [];
                    if (scaleFilter) filters.push(scaleFilter);
                    if (subtitleFile) filters.push("subtitles='" + escapeFFmpegSubtitlePath(subtitleFile) + "'");
                    command += '-vf "' + filters.join(",") + '" ';
                }
                if (frameRate > 0) command += '-r ' + frameRate + ' ';
                if (format === "mp4" || format === "hevc_mp4" || format === "av1_mp4") {
                    command += '-movflags +faststart ';
                }
            }
            command += '"' + outputPath + '" 2>&1"';
            return command;
        }

        sourceDd.onChange = function () {
            refreshSourceText();
            saveExportUiState();
        };
        formatDd.onChange = function () {
            refreshFormatUi();
            saveExportUiState();
        };
        videoBitrateDd.onChange = function () {
            refreshBitrateUi();
            saveExportUiState();
        };
        audioBitrateDd.onChange = function () {
            refreshBitrateUi();
            saveExportUiState();
        };
        videoCustomEdit.onChanging = updateVideoQualityIndicator;
        videoCustomEdit.onChange = saveExportUiState;
        audioCustomEdit.onChange = saveExportUiState;
        rateControlDd.onChange = function () {
            refreshFormatUi();
            saveExportUiState();
        };
        qualityDd.onChange = function () {
            if (!applyingPreset) presetDd.selection = 0;
            updateVideoQualityIndicator();
            saveExportUiState();
        };
        resolutionDd.onChange = function () {
            if (!applyingPreset) presetDd.selection = 0;
            updateVideoQualityIndicator();
            saveExportUiState();
        };
        fpsDd.onChange = function () {
            if (!applyingPreset) presetDd.selection = 0;
            saveExportUiState();
        };
        presetDd.onChange = function () {
            var presetIndex = presetDd.selection ? presetDd.selection.index : 0;
            if (presetIndex === 0) {
                saveExportUiState();
                return;
            }
            // Presets change format/quality/size, but they must not silently
            // overwrite the user's last rate-control choice. This also keeps
            // the saved CRF/bitrate mode intact when the window is reopened.
            var rememberedRateControl = rateControlDd.selection ?
                rateControlDd.selection.index : 0;
            applyingPreset = true;

            if (presetIndex === 1) {
                setDropdownIndex(formatDd, 0);
                setDropdownIndex(qualityDd, 1);
                setDropdownIndex(resolutionDd, 2);
                setDropdownIndex(fpsDd, 0);
                setDropdownIndex(videoBitrateDd, 2);
                setDropdownIndex(audioBitrateDd, 3);
            } else if (presetIndex === 2) {
                setDropdownIndex(formatDd, 0);
                setDropdownIndex(qualityDd, 2);
                setDropdownIndex(resolutionDd, 4);
                setDropdownIndex(fpsDd, 0);
                setDropdownIndex(videoBitrateDd, 8);
                setDropdownIndex(audioBitrateDd, 4);
            } else if (presetIndex === 3) {
                setDropdownIndex(formatDd, 0);
                setDropdownIndex(qualityDd, 1);
                setDropdownIndex(resolutionDd, 5);
                setDropdownIndex(fpsDd, 3);
                setDropdownIndex(videoBitrateDd, 1);
                setDropdownIndex(audioBitrateDd, 3);
            } else if (presetIndex === 4) {
                setDropdownIndex(formatDd, 1);
                setDropdownIndex(qualityDd, 1);
                setDropdownIndex(resolutionDd, 2);
                setDropdownIndex(fpsDd, 0);
                setDropdownIndex(videoBitrateDd, 1);
                setDropdownIndex(audioBitrateDd, 3);
            } else if (presetIndex === 5) {
                setDropdownIndex(formatDd, 1);
                setDropdownIndex(qualityDd, 0);
                setDropdownIndex(resolutionDd, 1);
                setDropdownIndex(fpsDd, 0);
                setDropdownIndex(videoBitrateDd, 0);
                setDropdownIndex(audioBitrateDd, 2);
            } else if (presetIndex === 6) {
                setDropdownIndex(formatDd, 1);
                setDropdownIndex(qualityDd, 2);
                setDropdownIndex(resolutionDd, 0);
                setDropdownIndex(fpsDd, 0);
                setDropdownIndex(videoBitrateDd, 6);
                setDropdownIndex(audioBitrateDd, 4);
            }
            setDropdownIndex(rateControlDd, rememberedRateControl);
            refreshFormatUi();
            applyingPreset = false;
            saveExportUiState();
        };
        additionalCb.onClick = function () {
            refreshFormatUi();
            saveExportUiState();
        };
        subtitleCb.onClick = function () {
            subtitleBtn.enabled = !!subtitleCb.value && !isAudioOnlyFormat();
        };
        subtitleBtn.onClick = function () {
            var f = File.openDialog("Choose SRT subtitle file", "*.srt");
            if (!f) return;
            if (!f.exists) {
                alert("Selected subtitle file does not exist.");
                return;
            }
            selectedSubtitleFile = f;
            subtitleText.text = f.name;
            subtitleText.helpTip = f.fsName;
        };
        browseOutputBtn.onClick = chooseOutputFile;
        exportFfmpegDiagBtn.onClick = function () {
            openFFmpegDiagnosticWindow();
        };

        exportBtn.onClick = function () {
            saveExportUiState();
            var format = getSelectedFormat();
            var videoKbps = getBitrateValue(videoBitrateDd, videoCustomEdit, videoBitrateValues);
            var audioKbps = getBitrateValue(audioBitrateDd, audioCustomEdit, audioBitrateValues);
            var qualityName = getQualityName();
            var rateControl = rateControlDd.selection && rateControlDd.selection.index === 1 ? "crf" : "bitrate";
            if (!isAudioOnlyFormat() && rateControl === "bitrate" && (!(videoKbps > 0))) {
                setStatus("Video bitrate must be a positive number.");
                return;
            }
            if (!(audioKbps > 0)) {
                setStatus("Audio bitrate must be a positive number.");
                return;
            }

            var outputPath = trimString(outputEdit.text || "");
            if (!outputPath) {
                outputPath = getDefaultOutputPath();
                outputEdit.text = outputPath;
            }
            rememberOutputFolder(outputPath);
            var wantedExt = getFormatExtension();
            if (getFileExtensionLower(outputPath) !== wantedExt) {
                outputPath = outputPath.replace(/\.[^\.\\\/]+$/, "") + "." + wantedExt;
                outputEdit.text = outputPath;
            }

            var inputPath = "";
            var sourceLabel = "";
            var tempRenderFile = null;
            var targets = null;

            if (isCompositionSource()) {
                tempRenderFile = new File(
                    Folder.temp.fsName + "/QuickTools_Comp_" + new Date().getTime() + ".avi"
                );
                if (!renderCompositionForFFmpeg(comp, tempRenderFile, setStatus)) {
                    try { if (tempRenderFile.exists) tempRenderFile.remove(); } catch (eRemoveRenderFail) {}
                    setStatus("Composition render failed. Check the After Effects Render Queue.");
                    return;
                }
                inputPath = tempRenderFile.fsName;
                sourceLabel = comp.name;
            } else {
                targets = collectSelectedVideoSources(comp);
                if (!targets || targets.length === 0) {
                    setStatus("Select a video layer first.");
                    return;
                }
                try {
                    inputPath = targets[0].file.fsName;
                    sourceLabel = targets[0].name;
                } catch (eInput) {}
            }

            if (!inputPath) {
                if (tempRenderFile) {
                    try { if (tempRenderFile.exists) tempRenderFile.remove(); } catch (eRemoveNoInput) {}
                }
                setStatus("Selected source file is unavailable.");
                return;
            }

            var ffmpegPath = resolveFFmpegExecutable();
            if (!ffmpegPath) {
                if (tempRenderFile) {
                    try { if (tempRenderFile.exists) tempRenderFile.remove(); } catch (eRemoveNoFFmpeg) {}
                }
                setStatus("FFmpeg not found. Open MP3 Tools to set its path.");
                return;
            }

            var subtitlePath = null;
            if (!isAudioOnlyFormat() && additionalCb.value && subtitleCb.value) {
                if (!selectedSubtitleFile || !selectedSubtitleFile.exists) {
                    if (tempRenderFile) {
                        try { if (tempRenderFile.exists) tempRenderFile.remove(); } catch (eRemoveNoSrt) {}
                    }
                    setStatus("Choose an SRT file or turn off Burn SRT subtitles.");
                    return;
                }
                subtitlePath = selectedSubtitleFile.fsName;
            }

            var outputFile = new File(outputPath);
            var command = buildExportCommand(
                ffmpegPath,
                inputPath,
                outputFile.fsName,
                format,
                videoKbps,
                audioKbps,
                subtitlePath,
                getScaleFilter(),
                getFrameRateValue(),
                qualityName,
                rateControl
            );

            setStatus("Exporting " + sourceLabel + "...");
            try {
                system.callSystem(command);
            } catch (eExport) {
                if (tempRenderFile) {
                    try { if (tempRenderFile.exists) tempRenderFile.remove(); } catch (eRemoveExportFail) {}
                }
                setStatus("Export failed: " + eExport.toString());
                return;
            }

            if (tempRenderFile) {
                try { if (tempRenderFile.exists) tempRenderFile.remove(); } catch (eRemoveRender) {}
            }
            if (hasNonEmptyFile(outputFile.fsName)) {
                setStatus("Export complete: " + outputFile.fsName);
            } else {
                setStatus("Export failed. Check the FFmpeg path, source, and output location.");
            }
        };

        closeBtn.onClick = function () {
            try { w.close(); } catch (eClose) {}
        };

        w.onClose = function () {
            exportWindowRef = null;
        };

        loadExportUiState();
        refreshSourceText();
        refreshFormatUi();
        try { w.center(); } catch (eCenter) {}
        exportWindowRef = w;
        w.show();
    }

    function getFileExtensionLower(name) {
        var n = name || "";
        var p = n.lastIndexOf(".");
        if (p < 0) return "";
        return n.substring(p + 1).toLowerCase();
    }

    function getDropifySelectedItem() {
        if (!dropifyList || !dropifyList.selection) return null;
        var sel = dropifyList.selection;
        try {
            if (sel.length !== undefined) {
                if (sel.length < 1) return null;
                return sel[0];
            }
        } catch (eLen) {}
        return sel;
    }

    function getSelectedDropifyFileInfo(showAlertIfMissing) {
        var selectedItem = getDropifySelectedItem();
        if (!selectedItem) {
            if (showAlertIfMissing) alert("Select an item in Dropify first.");
            return null;
        }

        var selectedName = selectedItem.text ? String(selectedItem.text) : "Item";
        var candidate = null;

        try {
            if (selectedItem.fileObj && selectedItem.fileObj.exists) {
                candidate = selectedItem.fileObj;
            }
        } catch (eObj) { candidate = null; }

        if (!candidate) {
            try {
                if (selectedItem.filePath) {
                    var f = new File(selectedItem.filePath);
                    if (f.exists) candidate = f;
                }
            } catch (ePath) { candidate = null; }
        }

        if (!candidate || !candidate.exists) {
            if (showAlertIfMissing) {
                var pth = (candidate && candidate.fsName) ? candidate.fsName : "(unknown)";
                alert("Selected file not found:\n" + pth);
            }
            return null;
        }

        return { file: candidate, name: selectedName };
    }

    function getSelectedDropifyPresetFileInfo(showAlertIfMissing) {
        var selectedInfo = getSelectedDropifyFileInfo(false);
        if (!selectedInfo) {
            if (showAlertIfMissing) alert("Select an .ffx preset in Dropify first.");
            return null;
        }

        var selectedName = selectedInfo.name || "Preset";
        var candidate = selectedInfo.file;

        var ext = "";
        try { if (candidate) ext = getFileExtensionLower(candidate.name); } catch (eExt) { ext = ""; }

        if (!candidate || !candidate.exists || ext !== "ffx") {
            if (showAlertIfMissing) {
                var pth = (candidate && candidate.fsName) ? candidate.fsName : "(unknown)";
                alert("Preset file not found or not .ffx:\n" + pth);
            }
            return null;
        }

        return { file: candidate, name: selectedName };
    }

    function importOrReuseDropifyFootageByPath(filePath) {
        if (!app.project || !filePath) return null;

        var fileObj = new File(filePath);
        if (!fileObj.exists) return null;

        var existing = findProjectFootageByPath(app.project, fileObj.fsName);
        if (existing) return existing;

        try {
            var importOptions = new ImportOptions(fileObj);
            if (!importOptions.canImportAs(ImportAsType.FOOTAGE)) return null;
            importOptions.importAs = ImportAsType.FOOTAGE;
            return app.project.importFile(importOptions);
        } catch (eImport) {
            return null;
        }
    }

    function addDropifyMediaAtLayerStarts(comp, layers, mediaFile, undoLabel) {
        if (!comp || !layers || layers.length === 0 || !mediaFile || !mediaFile.exists) return false;

        app.beginUndoGroup(undoLabel || "Dropify Media");
        try {
            var footageItem = importOrReuseDropifyFootageByPath(mediaFile.fsName);
            if (!footageItem) {
                alert("Could not import media:\n" + mediaFile.fsName);
                return false;
            }

            for (var i = 0; i < layers.length; i++) {
                var srcLayer = layers[i];
                var newLayer = comp.layers.add(footageItem);
                newLayer.startTime = srcLayer.startTime;
                try { newLayer.moveBefore(srcLayer); } catch (eMove) {}
            }

            for (var r = 0; r < layers.length; r++) {
                try { layers[r].selected = true; } catch (eSelRestore) {}
            }
            return true;
        } catch (e) {
            alert("Dropify media failed: " + e.toString());
            return false;
        } finally {
            app.endUndoGroup();
        }
    }

    function parseSrtEntries(srtText) {
        var entries = [];
        var blocks = String(srtText || "").split(/\r?\n\r?\n/);
        for (var i = 0; i < blocks.length; i++) {
            var lines = blocks[i].split(/\r?\n/);
            if (lines.length < 2) continue;

            var timeLine = lines[0];
            if (timeLine.indexOf("-->") < 0 && lines.length > 1) timeLine = lines[1];
            var m = timeLine.match(/(\d{2}:\d{2}:\d{2}[,\.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,\.]\d{3})/);
            if (!m) continue;

            var textStartIndex = (timeLine === lines[0]) ? 1 : 2;
            var txt = lines.slice(textStartIndex).join("\r");
            txt = String(txt || "").replace(/^\s+|\s+$/g, "");
            if (!txt) continue;

            entries.push({ start: m[1], end: m[2], text: txt });
        }
        return entries;
    }

    function srtTimeToSeconds(t) {
        var m = String(t || "").match(/(\d{2}):(\d{2}):(\d{2})[,\.](\d{3})/);
        if (!m) return 0;
        return (parseInt(m[1], 10) * 3600) + (parseInt(m[2], 10) * 60) + parseInt(m[3], 10) + (parseInt(m[4], 10) / 1000);
    }

    function applyPresetToLayersAtLayerStartsNoUndo(comp, layers, presetFile) {
        if (!comp || !layers || layers.length === 0 || !presetFile || !presetFile.exists) return 0;
        var originalTime = comp.time;
        var applied = 0;

        try {
            for (var i = 0; i < layers.length; i++) {
                var layer = layers[i];
                var layerStart = layer.startTime;

                for (var j = 0; j < layers.length; j++) {
                    try { layers[j].selected = false; } catch (eSelOff) {}
                }
                try { layer.selected = true; } catch (eSelOn) {}

                setCompTimeSafe(comp, layerStart);
                layer.applyPreset(presetFile);
                applied++;
            }
        } catch (eApply) {
        } finally {
            try { comp.time = originalTime; } catch (eTime) {}
            for (var r = 0; r < layers.length; r++) {
                try { layers[r].selected = true; } catch (eSelRestore) {}
            }
        }

        return applied;
    }

    function showCaptionImportSettingsDialog(defaultFontName) {
        var dlg = new Window("dialog", "Auto Captions Settings");
        dlg.orientation = "column";
        dlg.alignChildren = ["fill", "top"];
        dlg.spacing = 8;
        dlg.margins = 12;

        var selectedSrtFile = null;

        var rowWords = dlg.add("group");
        rowWords.orientation = "row";
        rowWords.add("statictext", undefined, "Words per caption:");
        var wordsEdit = rowWords.add("edittext", undefined, "1");
        wordsEdit.characters = 6;

        var rowFont = dlg.add("group");
        rowFont.orientation = "row";
        rowFont.add("statictext", undefined, "Font size:");
        var fontEdit = rowFont.add("edittext", undefined, "48");
        fontEdit.characters = 6;

        var rowFontSearch = dlg.add("group");
        rowFontSearch.orientation = "row";
        rowFontSearch.alignChildren = ["left", "center"];
        rowFontSearch.spacing = 8;
        rowFontSearch.add("statictext", undefined, "Find font:");
        var fontSearchEdit = rowFontSearch.add("edittext", undefined, "");
        fontSearchEdit.characters = 30;

        var rowFontPick = dlg.add("group");
        rowFontPick.orientation = "row";
        rowFontPick.alignChildren = ["left", "center"];
        rowFontPick.spacing = 8;
        rowFontPick.add("statictext", undefined, "Text font:");
        var fontDropdown = rowFontPick.add("dropdownlist", undefined, []);
        fontDropdown.preferredSize = [300, 22];

        var wantedFontKey = String(defaultFontName || "").toLowerCase();
        var fontList = getAvailableAEFonts(defaultFontName || "");

        function refreshCaptionFontDropdown(searchQuery, preferredPostScriptName) {
            var q = String(searchQuery || "").toLowerCase().replace(/^\s+|\s+$/g, "");
            var preferredKey = String(preferredPostScriptName || "").toLowerCase();
            var selectedFontIndex = -1;

            fontDropdown.removeAll();

            for (var fi = 0; fi < fontList.length; fi++) {
                var fontData = fontList[fi];
                var hay = (String(fontData.label || "") + " " + String(fontData.postScriptName || "")).toLowerCase();
                if (q && hay.indexOf(q) === -1) continue;

                var fontItem = fontDropdown.add("item", fontData.label);
                fontItem._postScriptName = fontData.postScriptName;
                if (selectedFontIndex === -1 && preferredKey && String(fontData.postScriptName || "").toLowerCase() === preferredKey) {
                    selectedFontIndex = fontDropdown.items.length - 1;
                }
            }

            if (fontDropdown.items.length > 0) {
                if (selectedFontIndex >= 0) fontDropdown.selection = fontDropdown.items[selectedFontIndex];
                else fontDropdown.selection = fontDropdown.items[0];
            }
        }

        fontSearchEdit.onChanging = function () {
            var keep = "";
            try {
                if (fontDropdown.selection && fontDropdown.selection._postScriptName) {
                    keep = String(fontDropdown.selection._postScriptName);
                }
            } catch (eKeep) {}
            refreshCaptionFontDropdown(fontSearchEdit.text, keep || wantedFontKey);
        };

        fontSearchEdit.onChange = fontSearchEdit.onChanging;

        refreshCaptionFontDropdown("", wantedFontKey);
        if (fontDropdown.items.length < 1) {
            rowFontPick.visible = false;
        }

        var rowColor = dlg.add("group");
        rowColor.orientation = "row";
        rowColor.add("statictext", undefined, "Text color:");
        var colorEdit = rowColor.add("edittext", undefined, "#FFFFFF");
        colorEdit.characters = 10;
        var pickColorBtn = rowColor.add("button", undefined, "Pick");

        pickColorBtn.onClick = function () {
            var picked = $.colorPicker();
            if (picked === -1) return;
            var hex = picked.toString(16).toUpperCase();
            while (hex.length < 6) hex = "0" + hex;
            colorEdit.text = "#" + hex;
        };

        var applyDropifyCb = dlg.add("checkbox", undefined, "Apply selected Dropify preset to all generated caption layers");
        applyDropifyCb.value = true;

        var rowSrt = dlg.add("group");
        rowSrt.orientation = "row";
        rowSrt.alignChildren = ["left", "center"];
        rowSrt.spacing = 8;
        rowSrt.add("statictext", undefined, "SRT file:");
        var pickSrtBtn = rowSrt.add("button", undefined, "Choose SRT File");

        var srtPathText = dlg.add("statictext", undefined, "No SRT file selected.");
        srtPathText.alignment = ["fill", "top"];

        pickSrtBtn.onClick = function () {
            var f = File.openDialog("Select a .srt subtitle file", "*.srt");
            if (!f) return;
            if (!f.exists) {
                alert("Selected SRT file does not exist.");
                return;
            }
            selectedSrtFile = f;
            srtPathText.text = "Selected: " + decodeURI(f.fsName);
            dlg.layout.layout(true);
        };

        var info = dlg.add("statictext", undefined, "CTI sync: first subtitle starts at current playhead.");
        info.alignment = ["fill", "top"];

        var bottom = dlg.add("group");
        bottom.orientation = "row";
        bottom.alignment = ["right", "top"];
        var okBtn = bottom.add("button", undefined, "Create", { name: "ok" });
        var cancelBtn = bottom.add("button", undefined, "Cancel", { name: "cancel" });

        okBtn.onClick = function () {
            var words = parseInt(wordsEdit.text, 10);
            var font = parseFloat(fontEdit.text);
            var colorText = String(colorEdit.text || "").replace(/^\s+|\s+$/g, "");
            var colorMatch = colorText.match(/^#?([0-9a-fA-F]{6})$/);
            var colorArray = null;

            if (!(words > 0)) {
                alert("Words per caption must be a positive number.");
                return;
            }
            if (!(font > 0)) {
                alert("Font size must be a positive number.");
                return;
            }
            if (fontDropdown.items.length > 0 && (!fontDropdown.selection || !fontDropdown.selection._postScriptName)) {
                alert("Please choose a valid text font.");
                return;
            }
            if (!colorMatch) {
                alert("Text color must be a hex value like #FFFFFF.");
                return;
            }
            colorText = colorMatch[1];
            colorArray = [
                parseInt(colorText.substr(0, 2), 16) / 255,
                parseInt(colorText.substr(2, 2), 16) / 255,
                parseInt(colorText.substr(4, 2), 16) / 255
            ];
            if (!selectedSrtFile || !selectedSrtFile.exists) {
                alert("Please choose an SRT file first.");
                return;
            }

            dlg._result = {
                wordsPerCaption: words,
                fontSize: font,
                fontPostScriptName: (fontDropdown.selection && fontDropdown.selection._postScriptName) ? String(fontDropdown.selection._postScriptName) : "",
                textColor: colorArray,
                applyDropify: !!applyDropifyCb.value,
                srtFile: selectedSrtFile
            };
            dlg.close(1);
        };

        cancelBtn.onClick = function () { dlg.close(0); };

        if (dlg.show() !== 1) return null;
        return dlg._result || null;
    }

    function importSrtCaptionsToActiveComp() {
        var comp = getActiveComp();
        if (!comp) return;

        var defaultFontName = "";
        try {
            if (comp.selectedLayers && comp.selectedLayers.length > 0) {
                var stProp = getLayerSourceTextProperty(comp.selectedLayers[0]);
                if (stProp) defaultFontName = String(stProp.value.font || "");
            }
        } catch (eSeedFont) {}

        var captionSettings = showCaptionImportSettingsDialog(defaultFontName);
        if (!captionSettings) return;

        var srtFile = captionSettings.srtFile;
        if (!srtFile.exists) {
            alert("Selected SRT file does not exist.");
            return;
        }

        var wordsPerCaption = captionSettings.wordsPerCaption;
        var fontSize = captionSettings.fontSize;
        var fontPostScriptName = String(captionSettings.fontPostScriptName || "");
        var textColor = captionSettings.textColor || [1, 1, 1];

        var srtText = "";
        if (!srtFile.open("r")) {
            alert("Failed to open SRT file.");
            return;
        }
        try {
            srtText = srtFile.read();
        } catch (eRead) {
            srtText = "";
        }
        try { srtFile.close(); } catch (eClose) {}

        if (!srtText) {
            alert("SRT file is empty or could not be read.");
            return;
        }

        var entries = parseSrtEntries(srtText);
        if (!entries || entries.length === 0) {
            alert("No valid subtitle entries found in SRT.");
            return;
        }

        app.beginUndoGroup("Auto Captions (SRT)");
        try {
            var createdLayers = [];
            var firstStart = srtTimeToSeconds(entries[0].start);
            var offset = comp.time - firstStart;
            var minDur = Math.max(comp.frameDuration, 0.001);

            for (var i = 0; i < entries.length; i++) {
                var e = entries[i];
                var words = String(e.text || "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "").split(" ");
                if (!words || words.length === 0) continue;

                var subStart = srtTimeToSeconds(e.start) + offset;
                var subEnd = srtTimeToSeconds(e.end) + offset;
                if (subEnd <= subStart) subEnd = subStart + minDur;
                if (subStart >= comp.duration) continue;
                if (subEnd > comp.duration) subEnd = comp.duration;

                var groupCount = Math.max(1, Math.ceil(words.length / wordsPerCaption));
                var groupDur = Math.max(minDur, (subEnd - subStart) / groupCount);

                for (var w = 0; w < words.length; w += wordsPerCaption) {
                    var chunk = words.slice(w, w + wordsPerCaption);
                    if (chunk.length < 1) continue;

                    var chunkText = chunk.join(" ");
                    var groupIndex = Math.floor(w / wordsPerCaption);
                    var groupStart = subStart + (groupIndex * groupDur);
                    var groupEnd = groupStart + groupDur;
                    if (groupEnd <= groupStart) groupEnd = groupStart + minDur;
                    if (groupEnd > comp.duration) groupEnd = comp.duration;
                    if (groupStart >= groupEnd) continue;

                    var textLayer = comp.layers.addText(chunkText);
                    textLayer.name = "CAP " + (createdLayers.length + 1);
                    textLayer.startTime = 0;
                    textLayer.inPoint = groupStart;
                    textLayer.outPoint = groupEnd;

                    try {
                        var sourceText = textLayer.property("Source Text");
                        var td = sourceText.value;
                        if (fontPostScriptName) td.font = fontPostScriptName;
                        td.fontSize = fontSize;
                        try { td.applyFill = true; } catch (eFillOn) {}
                        try { td.fillColor = textColor; } catch (eFillColor) {}
                        try { td.justification = ParagraphJustification.CENTER_JUSTIFY; } catch (eJust) {}
                        sourceText.setValue(td);
                    } catch (eText) {}

                    try {
                        var rect = textLayer.sourceRectAtTime(textLayer.inPoint, false);
                        textLayer.property("ADBE Transform Group").property("ADBE Anchor Point").setValue([
                            rect.left + rect.width / 2,
                            rect.top + rect.height / 2
                        ]);
                        textLayer.property("ADBE Transform Group").property("ADBE Position").setValue([
                            comp.width / 2,
                            comp.height / 2
                        ]);
                    } catch (ePos) {}

                    createdLayers.push(textLayer);
                }
            }

            if (createdLayers.length === 0) {
                alert("No caption layers were created from this SRT.");
                return;
            }

            var appliedCount = 0;
            if (captionSettings.applyDropify) {
                var presetInfo = getSelectedDropifyPresetFileInfo(false);
                if (presetInfo && presetInfo.file && presetInfo.file.exists) {
                    appliedCount = applyPresetToLayersAtLayerStartsNoUndo(comp, createdLayers, presetInfo.file);
                }
            }

            alert(createdLayers.length + " caption layers created." + (appliedCount > 0 ? ("\nDropify preset applied to " + appliedCount + " layer(s).") : ""));
        } catch (e) {
            alert("Auto captions failed: " + e.toString());
        }
        app.endUndoGroup();
    }

    function showCounterSettingsDialog() {
        var dlg = new Window("dialog", "Counter Formatter");
        dlg.orientation = "column";
        dlg.alignChildren = ["fill", "top"];
        dlg.spacing = 8;
        dlg.margins = 12;

        var rowStart = dlg.add("group");
        rowStart.orientation = "row";
        rowStart.add("statictext", undefined, "Start value:");
        var startEdit = rowStart.add("edittext", undefined, "100");
        startEdit.characters = 10;

        var rowDec = dlg.add("group");
        rowDec.orientation = "row";
        rowDec.add("statictext", undefined, "Decimals (0-9) - leave empty for raw value:");
        var decEdit = rowDec.add("edittext", undefined, "");
        decEdit.characters = 6;

        var unitPanel = dlg.add("panel", undefined, "Unit (choose one)");
        unitPanel.orientation = "row";
        unitPanel.alignChildren = ["left", "center"];
        unitPanel.margins = 8;

        var cbDollar = unitPanel.add("checkbox", undefined, "$ (prefix)");
        var cbPercent = unitPanel.add("checkbox", undefined, "%");
        var cbMillion = unitPanel.add("checkbox", undefined, "M");
        var cbThousand = unitPanel.add("checkbox", undefined, "K");
        cbDollar.value = false;

        var unitChecks = [cbDollar, cbPercent, cbMillion, cbThousand];
        for (var i = 0; i < unitChecks.length; i++) {
            unitChecks[i].onClick = function () {
                for (var j = 0; j < unitChecks.length; j++) {
                    if (unitChecks[j] !== this) unitChecks[j].value = false;
                }
            };
        }

        var bottom = dlg.add("group");
        bottom.orientation = "row";
        bottom.alignment = ["right", "top"];
        var okBtn = bottom.add("button", undefined, "Apply", { name: "ok" });
        var cancelBtn = bottom.add("button", undefined, "Cancel", { name: "cancel" });

        okBtn.onClick = function () {
            var startValue = parseFloat(startEdit.text);
            var decimals = null;
            var decText = String(decEdit.text || "").replace(/\s+/g, "");

            if (isNaN(startValue)) {
                alert("Start value must be a number.");
                return;
            }

            if (decText !== "") {
                var parsed = parseInt(decText, 10);
                if (isNaN(parsed) || parsed < 0 || parsed > 9) {
                    alert("Decimals must be from 0 to 9, or left empty for raw value.");
                    return;
                }
                decimals = parsed;
            }

            var unit = "";
            var isSuffix = true;
            if (cbDollar.value) { unit = "$"; isSuffix = false; }
            else if (cbPercent.value) { unit = "%"; isSuffix = true; }
            else if (cbMillion.value) { unit = "M"; isSuffix = true; }
            else if (cbThousand.value) { unit = "K"; isSuffix = true; }

            dlg._result = {
                startValue: startValue,
                decimals: decimals,
                unit: unit,
                isSuffix: isSuffix
            };
            dlg.close(1);
        };

        cancelBtn.onClick = function () { dlg.close(0); };

        if (dlg.show() !== 1) return null;
        return dlg._result || null;
    }

    function applyCounterFormatterToSelectedTextLayer() {
        var comp = getActiveComp();
        if (!comp) return;

        var layers = comp.selectedLayers;
        if (!layers || layers.length < 1 || layers[0].sourceText === undefined) {
            alert("Select a text layer first.");
            return;
        }

        var settings = showCounterSettingsDialog();
        if (!settings) return;

        var layer = layers[0];

        app.beginUndoGroup("Apply Counter Formatter");
        try {
            var effectGroup = layer.property("Effects");
            try {
                var oldCounter = layer.effect("Counter");
                if (oldCounter) oldCounter.remove();
            } catch (eOld) {}

            var sliderControl = effectGroup.addProperty("ADBE Slider Control");
            sliderControl.name = "Counter";
            sliderControl.property("Slider").setValue(settings.startValue);

            // Add a persistent decimals slider so users can toggle integer/float live.
            try {
                var oldDec = layer.effect("Counter Decimals");
                if (oldDec) oldDec.remove();
            } catch (eOldDec) {}
            var decimalsControl = effectGroup.addProperty("ADBE Slider Control");
            decimalsControl.name = "Counter Decimals";
            // Use -1 to represent "no decimals" (integer mode).
            if (settings.decimals === null) decimalsControl.property("Slider").setValue(-1);
            else decimalsControl.property("Slider").setValue(settings.decimals);

            var expressionCode = "var value = effect(\"Counter\")(\"Slider\");\n";
            expressionCode += "if (value instanceof Array) value = value[0];\n";
            expressionCode += "value = Number(value);\n";
            expressionCode += "var decV = effect(\"Counter Decimals\")(\"Slider\");\n";
            expressionCode += "var decimals = (isNaN(decV) || decV < 0) ? null : Math.round(decV);\n";
            expressionCode += "var formattedValue;\n";
            expressionCode += "if (decimals === null) formattedValue = String(Math.round(value));\n";
            expressionCode += "else formattedValue = value.toFixed(Math.max(0, Math.min(9, decimals)));\n";

            var unitString = "" + settings.unit;
            if (unitString === "") {
                expressionCode += "formattedValue" + ";";
            } else {
                var escaped = unitString.replace(/\\/g, "\\\\").replace(/\"/g, "\\\"");
                var wrapped = '"' + escaped + '"';
                if (settings.isSuffix) expressionCode += "formattedValue + " + wrapped + ";";
                else expressionCode += wrapped + " + formattedValue;";
            }

            var sourceTextProp = layer.property("Source Text");
            sourceTextProp.expression = expressionCode;
            sourceTextProp.expressionEnabled = true;
        } catch (e) {
            alert("Counter formatter failed: " + e.toString());
        }
        app.endUndoGroup();
    }

    function escapeForExpressionString(s) {
        return String(s || "").replace(/\\/g, "\\\\").replace(/\"/g, "\\\"");
    }

    function getAvailableAEFonts(seedPostScriptName) {
        var out = [];
        var seen = {};

        function pushFontObj(f) {
            if (!f) return;
            var post = "";
            var fam = "";
            var sty = "";
            try { post = String(f.postScriptName || ""); } catch (ePost) {}
            try { fam = String(f.familyName || f.nativeFamilyName || ""); } catch (eFam) {}
            try { sty = String(f.styleName || f.nativeStyleName || ""); } catch (eSty) {}

            post = post.replace(/^\s+|\s+$/g, "");
            fam = fam.replace(/^\s+|\s+$/g, "");
            sty = sty.replace(/^\s+|\s+$/g, "");
            if (!post) return;

            var key = post.toLowerCase();
            if (seen[key]) return;
            seen[key] = true;

            var label = fam;
            if (sty) label = (label ? (label + " - " + sty) : sty);
            if (!label) label = post;

            out.push({
                postScriptName: post,
                familyName: fam,
                styleName: sty,
                label: label
            });
        }

        function forEachCollectionItem(col, cb) {
            if (!col) return;
            var i;
            try {
                if (col.length !== undefined) {
                    for (i = 0; i < col.length; i++) cb(col[i]);
                    return;
                }
            } catch (eLen) {}

            // Some AE collections are array-like but quirky; fall back to for..in.
            try {
                for (var k in col) {
                    if (!col.hasOwnProperty(k)) continue;
                    if (k === "length") continue;
                    cb(col[k]);
                }
            } catch (eEnum) {}
        }

        try {
            if (app.fonts && app.fonts.pollForAndPushNonSystemFontFoldersChanges) {
                app.fonts.pollForAndPushNonSystemFontFoldersChanges();
            }
        } catch (ePoll) {}

        try {
            if (app.fonts && app.fonts.allFonts && app.fonts.allFonts.length !== undefined) {
                forEachCollectionItem(app.fonts.allFonts, function (group) {
                    forEachCollectionItem(group, pushFontObj);
                });
            }
        } catch (eGroups) {}

        try {
            if (app.fonts && app.fonts.fontsDuplicateByPostScriptName) {
                forEachCollectionItem(app.fonts.fontsDuplicateByPostScriptName, function (dupGroup) {
                    forEachCollectionItem(dupGroup, pushFontObj);
                });
            }
        } catch (eDup) {}

        try {
            if (app.fonts && app.fonts.fontsWithDefaultDesignAxes) {
                forEachCollectionItem(app.fonts.fontsWithDefaultDesignAxes, pushFontObj);
            }
        } catch (eVar) {}

        try {
            if (app.fonts && app.fonts.missingOrSubstitutedFonts) {
                forEachCollectionItem(app.fonts.missingOrSubstitutedFonts, pushFontObj);
            }
        } catch (eMiss) {}

        if (seedPostScriptName) {
            var seedKey = String(seedPostScriptName).toLowerCase();
            if (!seen[seedKey]) {
                out.push({
                    postScriptName: String(seedPostScriptName),
                    familyName: "",
                    styleName: "",
                    label: String(seedPostScriptName)
                });
                seen[seedKey] = true;
            }
        }

        out.sort(function (a, b) {
            var aa = String(a.label || "").toLowerCase();
            var bb = String(b.label || "").toLowerCase();
            if (aa < bb) return -1;
            if (aa > bb) return 1;
            return 0;
        });
        return out;
    }

    function openFontReplacerWindow() {
        if (!app.project) {
            alert("Open an After Effects project first.");
            return;
        }

        var activeComp = app.project.activeItem;
        if (!(activeComp instanceof CompItem)) activeComp = null;
        var fontSettingsSection = "Bipin_Quicktools_FontReplacer";
        var availableFonts = [];
        var fillColor = [1, 1, 1];
        var strokeColor = [0, 0, 0];

        function cloneColor(color) {
            return [
                Number(color && color.length > 0 ? color[0] : 1),
                Number(color && color.length > 1 ? color[1] : 1),
                Number(color && color.length > 2 ? color[2] : 1)
            ];
        }

        function colorLabel(color) {
            return "RGB " +
                Math.round(color[0] * 255) + ", " +
                Math.round(color[1] * 255) + ", " +
                Math.round(color[2] * 255);
        }

        function pickColor(previous) {
            var picked = -1;
            try { picked = $.colorPicker(); } catch (ePick) { picked = -1; }
            if (picked === -1 || picked === null || picked === undefined) return previous;
            var value = Number(picked);
            return [
                ((value >> 16) & 255) / 255,
                ((value >> 8) & 255) / 255,
                (value & 255) / 255
            ];
        }

        function sourceTextProperty(layer) {
            return getLayerSourceTextProperty(layer);
        }

        function allProjectComps() {
            var comps = [];
            for (var i = 1; i <= app.project.numItems; i++) {
                var item = null;
                try { item = app.project.item(i); } catch (eItem) {}
                try {
                    if (item && item instanceof CompItem) comps.push(item);
                } catch (eCompType) {}
            }
            return comps;
        }

        function findFontIndexByPostScript(dropdown, postScriptName) {
            var wanted = String(postScriptName || "").toLowerCase();
            if (!wanted) return -1;
            for (var i = 0; i < dropdown.items.length; i++) {
                var item = dropdown.items[i];
                if (String(item._postScriptName || "").toLowerCase() === wanted) return i;
            }
            return -1;
        }

        var w = new Window("dialog", "Font Replacer");
        w.orientation = "column";
        w.alignChildren = ["fill", "top"];
        w.spacing = 8;
        w.margins = 12;
        w.preferredSize = [760, 690];

        var heading = w.add("group");
        heading.orientation = "row";
        heading.alignChildren = ["left", "center"];
        var title = heading.add("statictext", undefined, "FONT REPLACER");
        try { title.graphics.font = ScriptUI.newFont("Arial", "BOLD", 25); } catch (eTitleFont) {}
        var titleSpacer = heading.add("group");
        titleSpacer.alignment = ["fill", "center"];
        var aeBadge = heading.add("statictext", undefined, "AE");
        try { aeBadge.graphics.font = ScriptUI.newFont("Arial", "BOLD", 22); } catch (eBadgeFont) {}

        var topActions = w.add("group");
        topActions.orientation = "row";
        topActions.alignChildren = ["fill", "center"];
        var resetBtn = topActions.add("button", undefined, "Reset Values");
        var preflightBtn = topActions.add("button", undefined, "Preflight");
        var refreshBtn = topActions.add("button", undefined, "Refresh Scan");
        var applyBtn = topActions.add("button", undefined, "Apply Changes");
        var presetsBtn = topActions.add("button", undefined, "Presets");

        var fontPanel = w.add("panel", undefined, "Font Selection");
        fontPanel.orientation = "column";
        fontPanel.alignChildren = ["fill", "top"];
        fontPanel.margins = 10;

        var fontSelectRow = fontPanel.add("group");
        fontSelectRow.orientation = "row";
        fontSelectRow.alignChildren = ["left", "center"];
        fontSelectRow.add("statictext", undefined, "Replace");
        var replaceDd = fontSelectRow.add("dropdownlist", undefined, ["Any"]);
        replaceDd.preferredSize = [210, 24];
        replaceDd.selection = 0;
        fontSelectRow.add("statictext", undefined, "New");
        var newFontSearch = fontSelectRow.add("edittext", undefined, "");
        newFontSearch.characters = 17;
        newFontSearch.helpTip = "Search installed or Adobe-activated fonts";
        var newFontDd = fontSelectRow.add("dropdownlist", undefined, []);
        newFontDd.preferredSize = [235, 24];

        var fontButtonRow = fontPanel.add("group");
        fontButtonRow.orientation = "row";
        var pickSelectedBtn = fontButtonRow.add("button", undefined, "Pick Font from Selected");
        var cloneStyleBtn = fontButtonRow.add("button", undefined, "Clone Style from Selected");

        var stylePanel = w.add("panel", undefined, "Styling");
        stylePanel.orientation = "column";
        stylePanel.alignChildren = ["fill", "top"];
        stylePanel.margins = 10;

        var styleRow1 = stylePanel.add("group");
        styleRow1.orientation = "row";
        styleRow1.alignChildren = ["left", "center"];
        var sizeCb = styleRow1.add("checkbox", undefined, "Size");
        var sizeEdit = styleRow1.add("edittext", undefined, "48");
        sizeEdit.characters = 6;
        var fillCb = styleRow1.add("checkbox", undefined, "Fill");
        var fillPickBtn = styleRow1.add("button", undefined, "Pick");
        var fillText = styleRow1.add("statictext", undefined, colorLabel(fillColor));
        fillText.characters = 18;

        var styleRow2 = stylePanel.add("group");
        styleRow2.orientation = "row";
        styleRow2.alignChildren = ["left", "center"];
        var strokeCb = styleRow2.add("checkbox", undefined, "Stroke");
        var strokeModeDd = styleRow2.add("dropdownlist", undefined, ["Change", "Force", "Remove"]);
        strokeModeDd.selection = 0;
        strokeModeDd.preferredSize = [90, 22];
        var strokePickBtn = styleRow2.add("button", undefined, "Pick");
        var strokeText = styleRow2.add("statictext", undefined, colorLabel(strokeColor));
        strokeText.characters = 18;
        styleRow2.add("statictext", undefined, "Width");
        var strokeWidthEdit = styleRow2.add("edittext", undefined, "3");
        strokeWidthEdit.characters = 5;

        var styleRow3 = stylePanel.add("group");
        styleRow3.orientation = "row";
        var smartBoxCb = styleRow3.add("checkbox", undefined, "Smart Box Resize");
        smartBoxCb.value = true;
        var autoScaleCb = styleRow3.add("checkbox", undefined, "Auto-scale");
        autoScaleCb.value = true;
        styleRow3.add("statictext", undefined, "Max %");
        var autoScaleLimitEdit = styleRow3.add("edittext", undefined, "10");
        autoScaleLimitEdit.characters = 5;

        var advancedPanel = w.add("panel", undefined, "Advanced Settings");
        advancedPanel.orientation = "column";
        advancedPanel.alignChildren = ["fill", "top"];
        advancedPanel.margins = 10;

        var advRow1 = advancedPanel.add("group");
        advRow1.orientation = "row";
        var trackingCb = advRow1.add("checkbox", undefined, "Tracking");
        var trackingEdit = advRow1.add("edittext", undefined, "0");
        trackingEdit.characters = 6;
        var kerningCb = advRow1.add("checkbox", undefined, "Kerning");
        var kerningDd = advRow1.add("dropdownlist", undefined, ["Metrics", "Optical", "None"]);
        kerningDd.selection = 0;
        kerningDd.preferredSize = [95, 22];

        var advRow2 = advancedPanel.add("group");
        advRow2.orientation = "row";
        var leadingCb = advRow2.add("checkbox", undefined, "Leading");
        var leadingEdit = advRow2.add("edittext", undefined, "0");
        leadingEdit.characters = 6;
        var autoLeadingCb = advRow2.add("checkbox", undefined, "Auto");
        autoLeadingCb.value = false;
        var capsCb = advRow2.add("checkbox", undefined, "Caps");
        var capsDd = advRow2.add("dropdownlist", undefined, ["None", "All Caps", "Small Caps"]);
        capsDd.selection = 0;
        capsDd.preferredSize = [105, 22];

        var advRow3 = advancedPanel.add("group");
        advRow3.orientation = "row";
        var allKeysCb = advRow3.add("checkbox", undefined, "Apply on all keys");
        allKeysCb.value = true;
        var disableExprCb = advRow3.add("checkbox", undefined, "Disable expressions");
        disableExprCb.value = true;
        var processLockedCb = advRow3.add("checkbox", undefined, "Process locked");

        var advRow4 = advancedPanel.add("group");
        advRow4.orientation = "row";
        var skipMultiFontCb = advRow4.add("checkbox", undefined, "Skip multi-font/key-style layers");
        var nestedCb = advRow4.add("checkbox", undefined, "Process nested comps");
        var selectedOnlyCb = advRow4.add("checkbox", undefined, "Selected text layers only");
        selectedOnlyCb.value = true;

        var scannerPanel = w.add("panel", undefined, "Comp Scanner");
        scannerPanel.orientation = "column";
        scannerPanel.alignChildren = ["fill", "top"];
        scannerPanel.margins = 10;
        var scanHeader = scannerPanel.add("group");
        scanHeader.orientation = "row";
        var compCountText = scanHeader.add("statictext", undefined, "0 comps");
        compCountText.alignment = ["fill", "center"];
        var selectAllBtn = scanHeader.add("button", undefined, "Select All");
        var deselectAllBtn = scanHeader.add("button", undefined, "Deselect All");
        var compList = scannerPanel.add("listbox", undefined, [], { multiselect: true });
        compList.preferredSize = [700, 140];

        var statusText = w.add("statictext", undefined,
            "Select text layers, choose a replacement font, then Apply Changes.");
        statusText.alignment = ["fill", "top"];

        var bottom = w.add("group");
        bottom.orientation = "row";
        bottom.alignment = ["right", "center"];
        var closeBtn = bottom.add("button", undefined, "Close", { name: "cancel" });

        function refreshFontDropdown(preferredPostScriptName) {
            var query = String(newFontSearch.text || "").toLowerCase()
                .replace(/^\s+|\s+$/g, "");
            var preferred = String(preferredPostScriptName || "").toLowerCase();
            newFontDd.removeAll();
            var selectIndex = -1;
            for (var i = 0; i < availableFonts.length; i++) {
                var fontData = availableFonts[i];
                var hay = (String(fontData.label || "") + " " +
                    String(fontData.postScriptName || "")).toLowerCase();
                if (query && hay.indexOf(query) < 0) continue;
                var item = newFontDd.add("item", fontData.label);
                item._postScriptName = fontData.postScriptName;
                if (selectIndex < 0 && preferred &&
                    String(fontData.postScriptName || "").toLowerCase() === preferred) {
                    selectIndex = newFontDd.items.length - 1;
                }
            }
            if (newFontDd.items.length > 0) {
                newFontDd.selection = selectIndex >= 0 ? selectIndex : 0;
            }
        }

        function addUsedFont(map, fontName) {
            var name = String(fontName || "").replace(/^\s+|\s+$/g, "");
            if (!name) return;
            var key = name.toLowerCase();
            if (!map[key]) map[key] = name;
        }

        function scanUsedFonts() {
            var used = {};
            var comps = allProjectComps();
            for (var ci = 0; ci < comps.length; ci++) {
                var comp = comps[ci];
                for (var li = 1; li <= comp.numLayers; li++) {
                    var prop = sourceTextProperty(comp.layer(li));
                    if (!prop) continue;
                    try {
                        if (prop.numKeys > 0) {
                            for (var k = 1; k <= prop.numKeys; k++) {
                                addUsedFont(used, prop.keyValue(k).font);
                            }
                        } else {
                            addUsedFont(used, prop.value.font);
                        }
                    } catch (eUsedFont) {}
                }
            }

            var previous = replaceDd.selection ? String(replaceDd.selection._postScriptName || "") : "";
            replaceDd.removeAll();
            var anyItem = replaceDd.add("item", "Any");
            anyItem._postScriptName = "";
            var names = [];
            for (var key in used) if (used.hasOwnProperty(key)) names.push(used[key]);
            names.sort();
            var selectedIndex = 0;
            for (var i = 0; i < names.length; i++) {
                var item = replaceDd.add("item", names[i]);
                item._postScriptName = names[i];
                if (String(names[i]).toLowerCase() === previous.toLowerCase()) {
                    selectedIndex = replaceDd.items.length - 1;
                }
            }
            replaceDd.selection = selectedIndex;
        }

        function refreshCompList() {
            var previousSelection = {};
            for (var p = 0; p < compList.items.length; p++) {
                if (compList.items[p].selected && compList.items[p]._comp) {
                    previousSelection[String(compList.items[p]._comp.id)] = true;
                }
            }
            compList.removeAll();
            var comps = allProjectComps();
            var selectedCount = 0;
            for (var i = 0; i < comps.length; i++) {
                var item = compList.add("item", comps[i].name);
                item._comp = comps[i];
                var shouldSelect = previousSelection[String(comps[i].id)] ||
                    (activeComp && comps[i] === activeComp);
                item.selected = !!shouldSelect;
                if (item.selected) selectedCount++;
            }
            compCountText.text = comps.length + " comp(s) · " + selectedCount + " selected";
        }

        function selectedComps() {
            var out = [];
            for (var i = 0; i < compList.items.length; i++) {
                if (compList.items[i].selected && compList.items[i]._comp) {
                    out.push(compList.items[i]._comp);
                }
            }
            if (out.length === 0 && activeComp) out.push(activeComp);
            return out;
        }

        function pushUniqueComp(arr, comp) {
            if (!comp) return;
            for (var i = 0; i < arr.length; i++) if (arr[i] === comp) return;
            arr.push(comp);
        }

        function expandNestedComps(comps) {
            var result = [];
            for (var i = 0; i < comps.length; i++) pushUniqueComp(result, comps[i]);
            if (!nestedCb.value) return result;

            for (var c = 0; c < result.length; c++) {
                var comp = result[c];
                for (var l = 1; l <= comp.numLayers; l++) {
                    try {
                        if (comp.layer(l).source instanceof CompItem) {
                            pushUniqueComp(result, comp.layer(l).source);
                        }
                    } catch (eNested) {}
                }
            }
            return result;
        }

        function collectTargetTextLayers() {
            var comps = expandNestedComps(selectedComps());
            var result = [];
            for (var c = 0; c < comps.length; c++) {
                var comp = comps[c];
                if (selectedOnlyCb.value) {
                    var selectedLayers = snapshotLayerArray(comp.selectedLayers);
                    for (var s = 0; s < selectedLayers.length; s++) {
                        if (sourceTextProperty(selectedLayers[s])) result.push(selectedLayers[s]);
                    }
                } else {
                    for (var l = 1; l <= comp.numLayers; l++) {
                        if (sourceTextProperty(comp.layer(l))) result.push(comp.layer(l));
                    }
                }
            }
            return result;
        }

        function matchesReplacementFont(textDocument) {
            if (!textDocument) return false;
            var wanted = replaceDd.selection ?
                String(replaceDd.selection._postScriptName || "") : "";
            if (!wanted) return true;
            var current = "";
            try { current = String(textDocument.font || ""); } catch (eFont) {}
            return current.toLowerCase() === wanted.toLowerCase();
        }

        function getLayerFontSet(layer) {
            var map = {};
            var count = 0;
            var prop = sourceTextProperty(layer);
            if (!prop) return { count: 0, map: map };
            function addDoc(doc) {
                var font = "";
                try { font = String(doc.font || ""); } catch (eFont) {}
                var key = font.toLowerCase();
                if (font && !map[key]) {
                    map[key] = true;
                    count++;
                }
            }
            try {
                if (prop.numKeys > 0) {
                    for (var k = 1; k <= prop.numKeys; k++) addDoc(prop.keyValue(k));
                } else {
                    addDoc(prop.value);
                }
            } catch (eDocs) {}
            return { count: count, map: map };
        }

        function applyKerning(textDocument) {
            if (!kerningCb.value) return;
            try {
                if (typeof AutoKernType !== "undefined") {
                    if (kerningDd.selection.index === 1) {
                        textDocument.autoKernType = AutoKernType.OPTICAL_KERN;
                    } else if (kerningDd.selection.index === 2) {
                        textDocument.autoKernType = AutoKernType.NO_AUTO_KERN;
                    } else {
                        textDocument.autoKernType = AutoKernType.METRIC_KERN;
                    }
                }
            } catch (eKern) {}
        }

        function applyCaps(textDocument) {
            if (!capsCb.value) return;
            try {
                if (typeof FontCapsOption !== "undefined" &&
                    textDocument.fontCapsOption !== undefined) {
                    if (capsDd.selection.index === 1) {
                        textDocument.fontCapsOption = FontCapsOption.FONT_ALL_CAPS;
                    } else if (capsDd.selection.index === 2) {
                        textDocument.fontCapsOption = FontCapsOption.FONT_SMALL_CAPS;
                    } else {
                        textDocument.fontCapsOption = FontCapsOption.FONT_NORMAL_CAPS;
                    }
                }
            } catch (eCaps) {}
        }

        function modifyDocument(textDocument, newFontName) {
            if (!textDocument || !matchesReplacementFont(textDocument)) return false;
            try { textDocument.font = newFontName; } catch (eSetFont) { return false; }
            if (sizeCb.value) {
                var size = parseFloat(sizeEdit.text);
                if (size > 0) try { textDocument.fontSize = size; } catch (eSize) {}
            }
            if (fillCb.value) {
                try {
                    textDocument.applyFill = true;
                    textDocument.fillColor = cloneColor(fillColor);
                } catch (eFill) {}
            }
            if (strokeCb.value) {
                var strokeMode = strokeModeDd.selection ? strokeModeDd.selection.index : 0;
                try {
                    if (strokeMode === 2) {
                        textDocument.applyStroke = false;
                    } else {
                        if (strokeMode === 1 || textDocument.applyStroke) {
                            textDocument.applyStroke = true;
                            textDocument.strokeColor = cloneColor(strokeColor);
                            var strokeWidth = parseFloat(strokeWidthEdit.text);
                            if (strokeWidth >= 0) textDocument.strokeWidth = strokeWidth;
                        }
                    }
                } catch (eStroke) {}
            }
            if (trackingCb.value) {
                var tracking = parseFloat(trackingEdit.text);
                if (!isNaN(tracking)) try { textDocument.tracking = tracking; } catch (eTracking) {}
            }
            if (leadingCb.value) {
                try {
                    textDocument.autoLeading = !!autoLeadingCb.value;
                    if (!autoLeadingCb.value) {
                        var leading = parseFloat(leadingEdit.text);
                        if (leading > 0) textDocument.leading = leading;
                    }
                } catch (eLeading) {}
            }
            applyKerning(textDocument);
            applyCaps(textDocument);
            return true;
        }

        function applyToLayer(layer, newFontName) {
            var prop = sourceTextProperty(layer);
            if (!prop) return false;
            if (skipMultiFontCb.value && getLayerFontSet(layer).count > 1) return false;

            var wasLocked = false;
            try { wasLocked = !!layer.locked; } catch (eLocked) {}
            if (wasLocked && !processLockedCb.value) return false;
            if (wasLocked) try { layer.locked = false; } catch (eUnlock) { return false; }

            var comp = null;
            try { comp = layer.containingComp; } catch (eComp) {}
            var sampleTime = comp ? comp.time : 0;
            var oldRect = null;
            if (autoScaleCb.value || smartBoxCb.value) {
                try { oldRect = layer.sourceRectAtTime(sampleTime, false); } catch (eOldRect) {}
            }

            var changed = false;
            try {
                if (disableExprCb.value) {
                    try { if (prop.expressionEnabled) prop.expressionEnabled = false; } catch (eDisableExpression) {}
                }

                if (prop.numKeys > 0) {
                    if (allKeysCb.value) {
                        for (var k = 1; k <= prop.numKeys; k++) {
                            var keyedDocument = prop.keyValue(k);
                            if (modifyDocument(keyedDocument, newFontName)) {
                                prop.setValueAtKey(k, keyedDocument);
                                changed = true;
                            }
                        }
                    } else {
                        var nearest = prop.nearestKeyIndex(sampleTime);
                        var oneDocument = prop.keyValue(nearest);
                        if (modifyDocument(oneDocument, newFontName)) {
                            prop.setValueAtKey(nearest, oneDocument);
                            changed = true;
                        }
                    }
                } else {
                    var document = prop.value;
                    if (modifyDocument(document, newFontName)) {
                        prop.setValue(document);
                        changed = true;
                    }
                }

                if (changed && oldRect && autoScaleCb.value) {
                    var newRect = null;
                    try { newRect = layer.sourceRectAtTime(sampleTime, false); } catch (eNewRect) {}
                    if (newRect && oldRect.width > 0 && newRect.width > 0) {
                        var widthRatio = oldRect.width / newRect.width;
                        var ratio = widthRatio;
                        if (smartBoxCb.value && oldRect.height > 0 && newRect.height > 0) {
                            ratio = Math.min(widthRatio, oldRect.height / newRect.height);
                        }
                        var limit = parseFloat(autoScaleLimitEdit.text);
                        if (!(limit >= 0)) limit = 10;
                        var minRatio = Math.max(0.01, 1 - (limit / 100));
                        var maxRatio = 1 + (limit / 100);
                        ratio = Math.max(minRatio, Math.min(maxRatio, ratio));
                        var scaleProp = layer.property("ADBE Transform Group").property("ADBE Scale");
                        var scale = scaleProp.value;
                        if (scale.length > 2) {
                            scaleProp.setValue([scale[0] * ratio, scale[1] * ratio, scale[2]]);
                        } else {
                            scaleProp.setValue([scale[0] * ratio, scale[1] * ratio]);
                        }
                    }
                }
            } finally {
                if (wasLocked) try { layer.locked = true; } catch (eRelock) {}
            }
            return changed;
        }

        function getSelectedTextLayer() {
            if (!activeComp) return null;
            var selected = snapshotLayerArray(activeComp.selectedLayers);
            for (var i = 0; i < selected.length; i++) {
                if (sourceTextProperty(selected[i])) return selected[i];
            }
            return null;
        }

        function setNewFontSelection(postScriptName) {
            newFontSearch.text = "";
            refreshFontDropdown(postScriptName);
            var index = findFontIndexByPostScript(newFontDd, postScriptName);
            if (index >= 0) newFontDd.selection = index;
        }

        function cloneStyleFromSelected() {
            var layer = getSelectedTextLayer();
            if (!layer) {
                alert("Select a text layer in the active composition first.");
                return;
            }
            var prop = sourceTextProperty(layer);
            var doc = null;
            try { doc = prop.valueAtTime(activeComp.time, false); } catch (eDoc) {
                try { doc = prop.value; } catch (eDocFallback) {}
            }
            if (!doc) return;

            try { setNewFontSelection(doc.font); } catch (eFont) {}
            try { sizeEdit.text = String(doc.fontSize); sizeCb.value = true; } catch (eSize) {}
            try {
                if (doc.fillColor) {
                    fillColor = cloneColor(doc.fillColor);
                    fillText.text = colorLabel(fillColor);
                    fillCb.value = !!doc.applyFill;
                }
            } catch (eFill) {}
            try {
                if (doc.strokeColor) {
                    strokeColor = cloneColor(doc.strokeColor);
                    strokeText.text = colorLabel(strokeColor);
                }
                strokeWidthEdit.text = String(doc.strokeWidth || 0);
                strokeCb.value = !!doc.applyStroke;
            } catch (eStroke) {}
            try { trackingEdit.text = String(doc.tracking || 0); trackingCb.value = true; } catch (eTracking) {}
            try {
                autoLeadingCb.value = !!doc.autoLeading;
                leadingEdit.text = String(doc.leading || 0);
                leadingCb.value = true;
            } catch (eLeading) {}
            statusText.text = "Cloned style controls from: " + layer.name;
        }

        function preflight() {
            var layers = collectTargetTextLayers();
            var matching = 0;
            var locked = 0;
            var expressions = 0;
            var multiFont = 0;
            for (var i = 0; i < layers.length; i++) {
                var prop = sourceTextProperty(layers[i]);
                if (!prop) continue;
                try { if (layers[i].locked) locked++; } catch (eLocked) {}
                try { if (prop.expressionEnabled) expressions++; } catch (eExpr) {}
                if (getLayerFontSet(layers[i]).count > 1) multiFont++;
                try {
                    var doc = prop.valueAtTime(layers[i].containingComp.time, false);
                    if (matchesReplacementFont(doc)) matching++;
                } catch (eMatch) {}
            }
            statusText.text = "Preflight: " + matching + " matching of " + layers.length +
                " text layer(s) · " + locked + " locked · " + expressions +
                " expression-driven · " + multiFont + " multi-key font style";
        }

        function resetValues() {
            replaceDd.selection = 0;
            newFontSearch.text = "";
            refreshFontDropdown("");
            sizeCb.value = false;
            sizeEdit.text = "48";
            fillCb.value = false;
            fillColor = [1, 1, 1];
            fillText.text = colorLabel(fillColor);
            strokeCb.value = false;
            strokeModeDd.selection = 0;
            strokeColor = [0, 0, 0];
            strokeText.text = colorLabel(strokeColor);
            strokeWidthEdit.text = "3";
            smartBoxCb.value = true;
            autoScaleCb.value = true;
            autoScaleLimitEdit.text = "10";
            trackingCb.value = false;
            trackingEdit.text = "0";
            kerningCb.value = false;
            kerningDd.selection = 0;
            leadingCb.value = false;
            leadingEdit.text = "0";
            autoLeadingCb.value = false;
            capsCb.value = false;
            capsDd.selection = 0;
            allKeysCb.value = true;
            disableExprCb.value = true;
            processLockedCb.value = false;
            skipMultiFontCb.value = false;
            nestedCb.value = false;
            selectedOnlyCb.value = true;
            statusText.text = "Values reset.";
        }

        function savePresetSettings() {
            function save(key, value) {
                try { app.settings.saveSetting(fontSettingsSection, key, String(value)); } catch (eSave) {}
            }
            save("replaceFont", replaceDd.selection ? replaceDd.selection._postScriptName || "" : "");
            save("newFont", newFontDd.selection ? newFontDd.selection._postScriptName || "" : "");
            save("sizeEnabled", sizeCb.value ? 1 : 0);
            save("size", sizeEdit.text);
            save("fillEnabled", fillCb.value ? 1 : 0);
            save("fillColor", fillColor.join(","));
            save("strokeEnabled", strokeCb.value ? 1 : 0);
            save("strokeMode", strokeModeDd.selection ? strokeModeDd.selection.index : 0);
            save("strokeColor", strokeColor.join(","));
            save("strokeWidth", strokeWidthEdit.text);
            save("trackingEnabled", trackingCb.value ? 1 : 0);
            save("tracking", trackingEdit.text);
            save("leadingEnabled", leadingCb.value ? 1 : 0);
            save("leading", leadingEdit.text);
            save("autoLeading", autoLeadingCb.value ? 1 : 0);
            save("allKeys", allKeysCb.value ? 1 : 0);
            save("disableExpr", disableExprCb.value ? 1 : 0);
            save("processLocked", processLockedCb.value ? 1 : 0);
            save("nested", nestedCb.value ? 1 : 0);
            save("selectedOnly", selectedOnlyCb.value ? 1 : 0);
            statusText.text = "Font Replacer preset saved.";
        }

        function loadPresetSettings() {
            function read(key, fallback) {
                try {
                    if (app.settings.haveSetting(fontSettingsSection, key)) {
                        return app.settings.getSetting(fontSettingsSection, key);
                    }
                } catch (eRead) {}
                return fallback;
            }
            var replaceFont = read("replaceFont", "");
            for (var r = 0; r < replaceDd.items.length; r++) {
                if (String(replaceDd.items[r]._postScriptName || "").toLowerCase() ===
                    String(replaceFont).toLowerCase()) replaceDd.selection = r;
            }
            setNewFontSelection(read("newFont", ""));
            sizeCb.value = read("sizeEnabled", "0") === "1";
            sizeEdit.text = read("size", "48");
            fillCb.value = read("fillEnabled", "0") === "1";
            var fc = read("fillColor", "1,1,1").split(",");
            fillColor = [parseFloat(fc[0]), parseFloat(fc[1]), parseFloat(fc[2])];
            fillText.text = colorLabel(fillColor);
            strokeCb.value = read("strokeEnabled", "0") === "1";
            strokeModeDd.selection = parseInt(read("strokeMode", "0"), 10) || 0;
            var sc = read("strokeColor", "0,0,0").split(",");
            strokeColor = [parseFloat(sc[0]), parseFloat(sc[1]), parseFloat(sc[2])];
            strokeText.text = colorLabel(strokeColor);
            strokeWidthEdit.text = read("strokeWidth", "3");
            trackingCb.value = read("trackingEnabled", "0") === "1";
            trackingEdit.text = read("tracking", "0");
            leadingCb.value = read("leadingEnabled", "0") === "1";
            leadingEdit.text = read("leading", "0");
            autoLeadingCb.value = read("autoLeading", "0") === "1";
            allKeysCb.value = read("allKeys", "1") === "1";
            disableExprCb.value = read("disableExpr", "1") === "1";
            processLockedCb.value = read("processLocked", "0") === "1";
            nestedCb.value = read("nested", "0") === "1";
            selectedOnlyCb.value = read("selectedOnly", "1") === "1";
            statusText.text = "Saved Font Replacer preset loaded.";
        }

        function openPresetDialog() {
            var p = new Window("dialog", "Font Replacer Presets");
            p.orientation = "column";
            p.alignChildren = ["fill", "top"];
            p.margins = 12;
            p.add("statictext", undefined, "Save or load one reusable Font Replacer setup.");
            var row = p.add("group");
            var saveBtn = row.add("button", undefined, "Save Current");
            var loadBtn = row.add("button", undefined, "Load Saved");
            var closePresetBtn = row.add("button", undefined, "Close", { name: "cancel" });
            saveBtn.onClick = function () { savePresetSettings(); p.close(); };
            loadBtn.onClick = function () { loadPresetSettings(); p.close(); };
            closePresetBtn.onClick = function () { p.close(); };
            try { p.center(); } catch (eCenterPreset) {}
            p.show();
        }

        function refreshAll() {
            var keepFont = newFontDd.selection ?
                String(newFontDd.selection._postScriptName || "") : "";
            availableFonts = getAvailableAEFonts(keepFont);
            refreshFontDropdown(keepFont);
            scanUsedFonts();
            refreshCompList();
            statusText.text = "Scan refreshed: " + availableFonts.length + " available font(s).";
        }

        newFontSearch.onChanging = function () {
            var keep = newFontDd.selection ?
                String(newFontDd.selection._postScriptName || "") : "";
            refreshFontDropdown(keep);
        };
        newFontSearch.onChange = newFontSearch.onChanging;

        fillPickBtn.onClick = function () {
            fillColor = pickColor(fillColor);
            fillText.text = colorLabel(fillColor);
            fillCb.value = true;
        };
        strokePickBtn.onClick = function () {
            strokeColor = pickColor(strokeColor);
            strokeText.text = colorLabel(strokeColor);
            strokeCb.value = true;
        };

        pickSelectedBtn.onClick = function () {
            var layer = getSelectedTextLayer();
            if (!layer) {
                alert("Select a text layer in the active composition first.");
                return;
            }
            var prop = sourceTextProperty(layer);
            var doc = null;
            try { doc = prop.valueAtTime(activeComp.time, false); } catch (eDoc) {
                try { doc = prop.value; } catch (eFallback) {}
            }
            if (!doc) return;
            try { setNewFontSelection(doc.font); } catch (eFont) {}
            statusText.text = "Picked font from: " + layer.name;
        };
        cloneStyleBtn.onClick = cloneStyleFromSelected;
        selectAllBtn.onClick = function () {
            for (var i = 0; i < compList.items.length; i++) compList.items[i].selected = true;
            compCountText.text = compList.items.length + " comp(s) · " +
                compList.items.length + " selected";
        };
        deselectAllBtn.onClick = function () {
            for (var i = 0; i < compList.items.length; i++) compList.items[i].selected = false;
            compCountText.text = compList.items.length + " comp(s) · 0 selected";
        };
        compList.onChange = function () {
            var selectedCount = 0;
            for (var i = 0; i < compList.items.length; i++) {
                if (compList.items[i].selected) selectedCount++;
            }
            compCountText.text = compList.items.length + " comp(s) · " +
                selectedCount + " selected";
        };
        resetBtn.onClick = resetValues;
        preflightBtn.onClick = preflight;
        refreshBtn.onClick = refreshAll;
        presetsBtn.onClick = openPresetDialog;
        applyBtn.onClick = function () {
            if (!newFontDd.selection || !newFontDd.selection._postScriptName) {
                alert("Choose a valid replacement font first.");
                return;
            }
            var layers = collectTargetTextLayers();
            if (layers.length === 0) {
                alert(selectedOnlyCb.value ?
                    "Select one or more text layers in the chosen composition(s)." :
                    "No text layers were found in the chosen composition(s).");
                return;
            }

            var newFontName = String(newFontDd.selection._postScriptName);
            var changed = 0;
            app.beginUndoGroup("Font Replacer");
            try {
                for (var i = 0; i < layers.length; i++) {
                    if (applyToLayer(layers[i], newFontName)) changed++;
                }
            } catch (eApply) {
                alert("Font Replacer failed: " + eApply.toString());
            }
            app.endUndoGroup();
            statusText.text = "Applied " + newFontName + " to " + changed +
                " of " + layers.length + " target text layer(s).";
        };
        closeBtn.onClick = function () { w.close(); };

        refreshAll();
        try { w.center(); } catch (eCenter) {}
        w.show();
    }

    function showFontLoopSettingsDialog(currentFontName, previewSourceTextProp, previewComp, previewAnchorLayer) {
        var dlg = new Window("dialog", "Font Loop");
        dlg.orientation = "column";
        dlg.alignChildren = ["fill", "top"];
        dlg.spacing = 8;
        dlg.margins = 12;

        // Preview features removed by request: keep this dialog lean and fast.
        var allFontsFast = getAvailableAEFonts(currentFontName);
        var selectedMapFast = {};
        if (currentFontName) selectedMapFast[String(currentFontName).toLowerCase()] = true;

        var searchRowFast = dlg.add("group");
        searchRowFast.orientation = "row";
        searchRowFast.add("statictext", undefined, "Search:");
        var searchEditFast = searchRowFast.add("edittext", undefined, "");
        searchEditFast.characters = 28;

        var fontPanelFast = dlg.add("panel", undefined, "Choose fonts");
        fontPanelFast.orientation = "column";
        fontPanelFast.alignChildren = ["fill", "top"];
        fontPanelFast.margins = 8;

        var pickerRowFast = fontPanelFast.add("group");
        pickerRowFast.orientation = "row";
        pickerRowFast.alignChildren = ["fill", "fill"];

        var availableListFast = pickerRowFast.add("listbox", undefined, [], { multiselect: true });
        availableListFast.preferredSize = [300, 240];

        var centerBtnsFast = pickerRowFast.add("group");
        centerBtnsFast.orientation = "column";
        centerBtnsFast.alignChildren = ["fill", "top"];
        var addBtnFast = centerBtnsFast.add("button", undefined, "Add >");
        var removeBtnFast = centerBtnsFast.add("button", undefined, "< Remove");
        var clearAllBtnFast = centerBtnsFast.add("button", undefined, "Clear");

        var selectedListFast = pickerRowFast.add("listbox", undefined, [], { multiselect: true });
        selectedListFast.preferredSize = [300, 240];

        var selectedCountTxtFast = fontPanelFast.add("statictext", undefined, "Selected: 0");

        function selectionToArrayFast(sel) {
            if (!sel) return [];
            if (sel.length !== undefined) {
                var arr = [];
                for (var i = 0; i < sel.length; i++) arr.push(sel[i]);
                return arr;
            }
            return [sel];
        }

        function updateSelectedCountLabelFast() {
            var c = 0;
            for (var k in selectedMapFast) {
                if (selectedMapFast.hasOwnProperty(k) && selectedMapFast[k]) c++;
            }
            selectedCountTxtFast.text = "Selected: " + c;
        }

        function refreshSelectedListFast() {
            selectedListFast.removeAll();
            for (var i = 0; i < allFontsFast.length; i++) {
                var fd = allFontsFast[i];
                var key = String(fd.postScriptName).toLowerCase();
                if (!selectedMapFast[key]) continue;
                var it = selectedListFast.add("item", fd.label);
                it._fontData = fd;
            }
            updateSelectedCountLabelFast();
        }

        function refreshAvailableListFast() {
            availableListFast.removeAll();
            var q = String(searchEditFast.text || "").toLowerCase().replace(/^\s+|\s+$/g, "");
            for (var i = 0; i < allFontsFast.length; i++) {
                var fd = allFontsFast[i];
                if (q) {
                    var hay = (String(fd.label || "") + " " + String(fd.postScriptName || "")).toLowerCase();
                    if (hay.indexOf(q) === -1) continue;
                }
                var it = availableListFast.add("item", fd.label);
                it._fontData = fd;
            }
            if (availableListFast.items.length > 0) availableListFast.selection = availableListFast.items[0];
        }

        function addSelectionFromAvailableFast() {
            var sel = selectionToArrayFast(availableListFast.selection);
            if (sel.length < 1) return;
            for (var i = 0; i < sel.length; i++) {
                var fd = sel[i]._fontData;
                if (!fd) continue;
                selectedMapFast[String(fd.postScriptName).toLowerCase()] = true;
            }
            refreshSelectedListFast();
        }

        function removeSelectionFromSelectedFast() {
            var sel = selectionToArrayFast(selectedListFast.selection);
            if (sel.length < 1) return;
            for (var i = 0; i < sel.length; i++) {
                var fd = sel[i]._fontData;
                if (!fd) continue;
                delete selectedMapFast[String(fd.postScriptName).toLowerCase()];
            }
            refreshSelectedListFast();
        }

        searchEditFast.onChanging = refreshAvailableListFast;
        addBtnFast.onClick = addSelectionFromAvailableFast;
        removeBtnFast.onClick = removeSelectionFromSelectedFast;
        clearAllBtnFast.onClick = function () {
            selectedMapFast = {};
            refreshSelectedListFast();
        };
        availableListFast.onDoubleClick = addSelectionFromAvailableFast;
        selectedListFast.onDoubleClick = removeSelectionFromSelectedFast;

        refreshAvailableListFast();
        refreshSelectedListFast();

        var notesFast = dlg.add("statictext", undefined, "Use Font Index slider after Apply: 0 = first selected font, 1 = second, 2 = third, etc.", { multiline: true });
        notesFast.alignment = ["left", "top"];

        var bottomFast = dlg.add("group");
        bottomFast.orientation = "row";
        bottomFast.alignment = ["right", "top"];
        var okBtnFast = bottomFast.add("button", undefined, "Apply", { name: "ok" });
        var cancelBtnFast = bottomFast.add("button", undefined, "Cancel", { name: "cancel" });

        okBtnFast.onClick = function () {
            var fonts = [];
            for (var i = 0; i < allFontsFast.length; i++) {
                var fd = allFontsFast[i];
                if (selectedMapFast[String(fd.postScriptName).toLowerCase()]) {
                    fonts.push(String(fd.postScriptName));
                }
            }
            if (fonts.length < 1) {
                alert("Select at least one font.");
                return;
            }
            dlg._result = { fonts: fonts };
            dlg.close(1);
        };

        cancelBtnFast.onClick = function () { dlg.close(0); };

        if (dlg.show() !== 1) return null;
        return dlg._result || null;

        var allFonts = getAvailableAEFonts(currentFontName);
        var selectedMap = {};
        if (currentFontName) selectedMap[String(currentFontName).toLowerCase()] = true;
        var systemPreviewFile = new File(Folder.temp.fsName + "\\QuickTools_FontPreview.html");
        var systemPreviewOpened = false;

        var previewState = {
            captured: false,
            expression: "",
            expressionEnabled: false,
            textDoc: null
        };
        var compPreviewLayer = null;
        var compPreviewCreated = false;
        var compPreviewText = "AaBb 123 The Quick Brown Fox";

        function getCompPreviewSourceText() {
            if (!compPreviewLayer) return null;
            try {
                return getLayerSourceTextProperty(compPreviewLayer);
            } catch (eGet) {
                return null;
            }
        }

        function ensureCompPreviewLayer() {
            if (!previewComp || !(previewComp instanceof CompItem)) return null;
            if (compPreviewLayer) {
                try {
                    var p = getCompPreviewSourceText();
                    if (p) return compPreviewLayer;
                } catch (eAlive) {}
            }

            try {
                compPreviewLayer = previewComp.layers.addText(compPreviewText);
                compPreviewCreated = true;
                compPreviewLayer.name = "QT_FontPreview_TEMP";
                try { compPreviewLayer.enabled = true; } catch (eEnabled) {}
                try { compPreviewLayer.shy = false; } catch (eShy) {}
                try { compPreviewLayer.moveToBeginning(); } catch (eMove) {}

                try {
                    var tr = compPreviewLayer.property("ADBE Transform Group");
                    var pos = tr.property("ADBE Position");
                    var targetPos = [previewComp.width * 0.5, previewComp.height * 0.2];

                    if (previewAnchorLayer) {
                        try {
                            var anchorPos = previewAnchorLayer.property("ADBE Transform Group").property("ADBE Position").value;
                            if (anchorPos && anchorPos.length >= 2) {
                                targetPos[0] = anchorPos[0];
                                targetPos[1] = anchorPos[1];
                            }
                        } catch (eAnchorPos) {}

                        try {
                            if (previewAnchorLayer.sourceRectAtTime) {
                                var rr = previewAnchorLayer.sourceRectAtTime(previewComp.time, false);
                                if (rr && rr.height > 0) {
                                    targetPos[1] -= Math.max(80, rr.height * 0.9);
                                } else {
                                    targetPos[1] -= 90;
                                }
                            } else {
                                targetPos[1] -= 90;
                            }
                        } catch (eAnchorRect) {
                            targetPos[1] -= 90;
                        }
                    }

                    targetPos[0] = Math.max(80, Math.min(previewComp.width - 80, targetPos[0]));
                    targetPos[1] = Math.max(60, Math.min(previewComp.height - 60, targetPos[1]));
                    pos.setValue(targetPos);
                } catch (ePos) {}

                var st = getCompPreviewSourceText();
                if (st) {
                    var td = st.value;
                    try { td.text = compPreviewText; } catch (eText) {}
                    try { td.fontSize = Math.max(42, Math.round(previewComp.width * 0.07)); } catch (eSize) {}
                    try { td.justification = ParagraphJustification.CENTER_JUSTIFY; } catch (eJust) {}
                    try { td.fillColor = [1, 1, 1]; } catch (eFill) {}
                    st.setValue(td);
                }
            } catch (eCreatePrev) {
                compPreviewLayer = null;
            }
            return compPreviewLayer;
        }

        function applyCompPreviewLayerFont(fd) {
            if (!fd || !fd.postScriptName) return;
            var layer = ensureCompPreviewLayer();
            if (!layer) return;
            var st = getCompPreviewSourceText();
            if (!st) return;

            try {
                var td = st.value;
                try { td.text = compPreviewText; } catch (eText2) {}
                td.font = String(fd.postScriptName);
                st.setValue(td);
                try { app.refresh(); } catch (eRefresh1) {}
            } catch (eSetCompPrev) {}
        }

        function cleanupCompPreviewLayer() {
            if (!compPreviewLayer || !compPreviewCreated) return;
            try { compPreviewLayer.remove(); } catch (eRm) {}
            compPreviewLayer = null;
            compPreviewCreated = false;
        }

        function captureCompPreviewStateOnce() {
            if (!previewSourceTextProp || previewState.captured) return;
            previewState.captured = true;
            try { previewState.expression = String(previewSourceTextProp.expression || ""); } catch (eExpr) {}
            try { previewState.expressionEnabled = !!previewSourceTextProp.expressionEnabled; } catch (eExprEn) {}
            try { previewState.textDoc = previewSourceTextProp.value; } catch (eDoc) {}
            try {
                if (previewState.expressionEnabled) previewSourceTextProp.expressionEnabled = false;
            } catch (eDisableExpr) {}
        }

        function applyCompPreviewFont(fd) {
            if (!previewSourceTextProp || !fd || !fd.postScriptName) return;
            captureCompPreviewStateOnce();

            try {
                var td = previewSourceTextProp.value;
                td.font = String(fd.postScriptName);
                previewSourceTextProp.setValue(td);
                try { app.refresh(); } catch (eRefresh2) {}
            } catch (eSetPreview) {}
        }

        function restoreCompPreviewState() {
            if (!previewSourceTextProp || !previewState.captured) return;

            try {
                if (previewState.textDoc !== null) previewSourceTextProp.setValue(previewState.textDoc);
            } catch (eRestoreDoc) {}
            try { previewSourceTextProp.expression = previewState.expression; } catch (eRestoreExpr) {}
            try { previewSourceTextProp.expressionEnabled = previewState.expressionEnabled; } catch (eRestoreExprEn) {}
        }

        var searchRow = dlg.add("group");
        searchRow.orientation = "row";
        searchRow.add("statictext", undefined, "Search:");
        var searchEdit = searchRow.add("edittext", undefined, "");
        searchEdit.characters = 24;
        var aeGridPreviewBtn = searchRow.add("button", undefined, "AE Grid Preview");
        var sysPreviewBtn = searchRow.add("button", undefined, "System Preview");

        var fontPanel = dlg.add("panel", undefined, "Choose fonts");
        fontPanel.orientation = "column";
        fontPanel.alignChildren = ["fill", "top"];
        fontPanel.margins = 8;

        var pickerRow = fontPanel.add("group");
        pickerRow.orientation = "row";
        pickerRow.alignChildren = ["fill", "fill"];

        var availableList = pickerRow.add("listbox", undefined, [], { multiselect: true });
        availableList.preferredSize = [250, 190];

        var centerBtns = pickerRow.add("group");
        centerBtns.orientation = "column";
        centerBtns.alignChildren = ["fill", "top"];
        var addBtn = centerBtns.add("button", undefined, "Add >");
        var removeBtn = centerBtns.add("button", undefined, "< Remove");
        var clearAllBtn = centerBtns.add("button", undefined, "Clear");

        var selectedList = pickerRow.add("listbox", undefined, [], { multiselect: true });
        selectedList.preferredSize = [250, 190];

        var previewTxt = fontPanel.add("statictext", undefined, "Sample preview: AaBb 123");
        previewTxt.preferredSize = [520, 22];

        var samplePanel = fontPanel.add("panel", undefined, "Live samples");
        samplePanel.orientation = "column";
        samplePanel.alignChildren = ["fill", "top"];
        samplePanel.margins = 8;
        samplePanel.preferredSize = [520, 120];

        var sampleListCol = samplePanel.add("group");
        sampleListCol.orientation = "column";
        sampleListCol.alignChildren = ["fill", "top"];
        sampleListCol.alignment = ["fill", "fill"];
        sampleListCol.minimumSize = [500, 86];
        sampleListCol.preferredSize = [500, 86];

        var selectedCountTxt = fontPanel.add("statictext", undefined, "Selected: 0");

        function selectionToArray(sel) {
            if (!sel) return [];
            if (sel.length !== undefined) {
                var arr = [];
                for (var i = 0; i < sel.length; i++) arr.push(sel[i]);
                return arr;
            }
            return [sel];
        }

        function getSelectedCount() {
            var c = 0;
            for (var k in selectedMap) {
                if (selectedMap.hasOwnProperty(k) && selectedMap[k]) c++;
            }
            return c;
        }

        function updateSelectedCountLabel() {
            selectedCountTxt.text = "Selected: " + getSelectedCount();
        }

        function escapeHtml(s) {
            var t = String(s || "");
            t = t.replace(/&/g, "&amp;");
            t = t.replace(/</g, "&lt;");
            t = t.replace(/>/g, "&gt;");
            t = t.replace(/\"/g, "&quot;");
            return t;
        }

        function cssWeightFromStyle(styleName) {
            var s = String(styleName || "").toLowerCase();
            if (s.indexOf("black") !== -1) return "900";
            if (s.indexOf("extra bold") !== -1 || s.indexOf("extrabold") !== -1) return "800";
            if (s.indexOf("semi") !== -1 || s.indexOf("demi") !== -1) return "600";
            if (s.indexOf("bold") !== -1) return "700";
            if (s.indexOf("light") !== -1) return "300";
            return "400";
        }

        function cssStyleFromStyle(styleName) {
            var s = String(styleName || "").toLowerCase();
            if (s.indexOf("italic") !== -1 || s.indexOf("oblique") !== -1) return "italic";
            return "normal";
        }

        function updateSystemFontPreview(fontItems, shouldOpenInBrowser) {
            if (!fontItems || fontItems.length < 1) {
                alert("Select one or more fonts to preview.");
                return;
            }

            var maxRows = Math.min(fontItems.length, 30);
            var rows = [];
            for (var i = 0; i < maxRows; i++) {
                var fd = fontItems[i];
                if (!fd) continue;
                var fam = String(fd.familyName || "");
                var post = String(fd.postScriptName || "");
                var style = String(fd.styleName || "");
                var label = String(fd.label || post || fam || "(unknown)");

                var familyCss = "'" + escapeHtml(fam || post) + "'";
                if (post && post !== fam) familyCss = familyCss + ", '" + escapeHtml(post) + "'";

                rows.push(
                    "<div class='row'>" +
                    "<div class='name'>" + escapeHtml(label) + "</div>" +
                    "<div class='sample' style=\"font-family:" + familyCss + ", sans-serif; font-style:" + cssStyleFromStyle(style) + "; font-weight:" + cssWeightFromStyle(style) + ";\">AaBb 123 The Quick Brown Fox Jumps Over 7890</div>" +
                    "</div>"
                );
            }

            var html = "<!doctype html><html><head><meta charset='utf-8'><meta http-equiv='refresh' content='1'><title>QuickTools Font Preview</title>" +
                "<style>body{font-family:Segoe UI,Arial,sans-serif;background:#15171c;color:#e7eaf0;margin:0;padding:18px;}" +
                "h1{font-size:18px;margin:0 0 12px 0;}" +
                ".meta{opacity:.8;margin-bottom:12px;font-size:12px;}" +
                ".row{padding:10px 12px;border:1px solid #2b2f39;border-radius:10px;margin:8px 0;background:#1c1f27;}" +
                ".name{font-size:12px;opacity:.85;margin-bottom:6px;}" +
                ".sample{font-size:30px;line-height:1.25;}</style></head><body>" +
                "<h1>System Font Preview</h1><div class='meta'>Real OS/browser rendering preview for selected fonts. Auto-refreshes every 1 second.</div>" +
                rows.join("") +
                "</body></html>";

            try {
                systemPreviewFile.encoding = "UTF-8";
                systemPreviewFile.open("w");
                systemPreviewFile.write(html);
                systemPreviewFile.close();
                if (shouldOpenInBrowser && !systemPreviewOpened) {
                    systemPreviewFile.execute();
                    systemPreviewOpened = true;
                }
            } catch (eWrite) {
                try { if (systemPreviewFile && systemPreviewFile.opened) systemPreviewFile.close(); } catch (eClose) {}
                alert("Could not open system font preview.\n" + eWrite.toString());
            }
        }

        function syncSystemPreviewIfOpened() {
            if (!systemPreviewOpened) return;
            var sampleFonts = collectSampleFonts();
            if (sampleFonts.length < 1) {
                for (var i = 0; i < allFonts.length; i++) {
                    var fd = allFonts[i];
                    if (selectedMap[String(fd.postScriptName).toLowerCase()]) sampleFonts.push(fd);
                    if (sampleFonts.length >= 12) break;
                }
            }
            if (sampleFonts.length > 0) updateSystemFontPreview(sampleFonts, false);
        }

        function collectFontsForExternalPreview(maxCount) {
            var out = collectSampleFonts();
            var cap = Math.max(1, maxCount || 12);
            if (out.length < 1) {
                for (var i = 0; i < allFonts.length; i++) {
                    var fd = allFonts[i];
                    if (selectedMap[String(fd.postScriptName).toLowerCase()]) out.push(fd);
                    if (out.length >= cap) break;
                }
            }
            if (out.length > cap) out = out.slice(0, cap);
            return out;
        }

        function findProjectCompByName(compName) {
            if (!app.project) return null;
            for (var i = 1; i <= app.project.numItems; i++) {
                var it = app.project.item(i);
                if (it instanceof CompItem && it.name === compName) return it;
            }
            return null;
        }

        function getOrCreateAEGridPreviewComp() {
            var compName = "QT_FontPreview_GRID";
            var c = findProjectCompByName(compName);
            if (c) return c;

            var w = (previewComp && previewComp.width) ? previewComp.width : 1920;
            var h = (previewComp && previewComp.height) ? previewComp.height : 1080;
            var pa = (previewComp && previewComp.pixelAspect) ? previewComp.pixelAspect : 1;
            var dur = (previewComp && previewComp.duration) ? Math.max(5, previewComp.duration) : 10;
            var fps = (previewComp && previewComp.frameRate) ? previewComp.frameRate : 30;

            c = app.project.items.addComp(compName, w, h, pa, dur, fps);
            return c;
        }

        function clearAllCompLayers(c) {
            if (!c) return;
            for (var i = c.numLayers; i >= 1; i--) {
                try { c.layer(i).remove(); } catch (eRmLayer) {}
            }
        }

        function buildAEGridPreview(fontItems) {
            if (!fontItems || fontItems.length < 1) {
                alert("Select one or more fonts to preview.");
                return;
            }

            var c = getOrCreateAEGridPreviewComp();
            if (!c) {
                alert("Could not create AE grid preview comp.");
                return;
            }

            clearAllCompLayers(c);

            var bg = null;
            try {
                bg = c.layers.addSolid([0.08, 0.09, 0.12], "BG", c.width, c.height, c.pixelAspect, c.duration);
                bg.moveToEnd();
                bg.locked = true;
            } catch (eBg) {}

            var title = null;
            try {
                title = c.layers.addText("QuickTools AE Grid Preview");
                var stTitle = getLayerSourceTextProperty(title);
                if (stTitle) {
                    var tdTitle = stTitle.value;
                    tdTitle.fontSize = Math.max(28, Math.round(c.width * 0.02));
                    tdTitle.fillColor = [1, 1, 1];
                    tdTitle.justification = ParagraphJustification.LEFT_JUSTIFY;
                    stTitle.setValue(tdTitle);
                }
                title.property("ADBE Transform Group").property("ADBE Position").setValue([60, 56]);
            } catch (eTitle) {}

            var cols = 2;
            var marginX = 60;
            var marginTop = 110;
            var gapX = 40;
            var gapY = 28;
            var cellW = Math.floor((c.width - (marginX * 2) - gapX) / cols);
            var cellH = 170;
            var maxRowsFit = Math.max(1, Math.floor((c.height - marginTop - 60) / (cellH + gapY)));
            var maxItems = Math.min(fontItems.length, cols * maxRowsFit);

            for (var i = 0; i < maxItems; i++) {
                var fd = fontItems[i];
                var col = i % cols;
                var row = Math.floor(i / cols);
                var x0 = marginX + col * (cellW + gapX);
                var y0 = marginTop + row * (cellH + gapY);

                try {
                    var nameLayer = c.layers.addText(String(fd.label || fd.postScriptName || "(font)"));
                    var stName = getLayerSourceTextProperty(nameLayer);
                    if (stName) {
                        var tdName = stName.value;
                        tdName.fontSize = Math.max(18, Math.round(cellW * 0.03));
                        tdName.fillColor = [0.82, 0.87, 0.95];
                        tdName.justification = ParagraphJustification.LEFT_JUSTIFY;
                        stName.setValue(tdName);
                    }
                    nameLayer.property("ADBE Transform Group").property("ADBE Position").setValue([x0, y0]);
                } catch (eNameLayer) {}

                try {
                    var sampleLayer = c.layers.addText("AaBb 123 The Quick Brown Fox");
                    var stSample = getLayerSourceTextProperty(sampleLayer);
                    if (stSample) {
                        var tdSample = stSample.value;
                        tdSample.font = String(fd.postScriptName || "");
                        tdSample.fontSize = Math.max(36, Math.round(cellW * 0.07));
                        tdSample.fillColor = [1, 1, 1];
                        tdSample.justification = ParagraphJustification.LEFT_JUSTIFY;
                        stSample.setValue(tdSample);
                    }
                    sampleLayer.property("ADBE Transform Group").property("ADBE Position").setValue([x0, y0 + 56]);
                } catch (eSampleLayer) {}
            }

            try {
                c.openInViewer();
                c.time = 0;
                app.project.activeItem = c;
                app.refresh();
            } catch (eOpen) {}
        }

        function normalizeScriptUIFontStyle(styleName) {
            var s = String(styleName || "").toLowerCase();
            var hasBold = (s.indexOf("bold") !== -1) || (s.indexOf("black") !== -1) || (s.indexOf("semibold") !== -1) || (s.indexOf("demi") !== -1);
            var hasItalic = (s.indexOf("italic") !== -1) || (s.indexOf("oblique") !== -1);
            if (hasBold && hasItalic) return "BOLDITALIC";
            if (hasBold) return "BOLD";
            if (hasItalic) return "ITALIC";
            return "REGULAR";
        }

        function makePreviewFont(fd, sizePx) {
            var fnt = null;
            var size = Math.max(10, parseInt(sizePx, 10) || 13);

            try {
                if (fd && fd.postScriptName) {
                    fnt = ScriptUI.newFont(String(fd.postScriptName), "REGULAR", size);
                    if (fnt) return fnt;
                }
            } catch (ePost) {}

            try {
                if (fd && fd.familyName) {
                    fnt = ScriptUI.newFont(String(fd.familyName), normalizeScriptUIFontStyle(fd.styleName), size);
                    if (fnt) return fnt;
                }
            } catch (eFamStyled) {}

            try {
                if (fd && fd.familyName) {
                    fnt = ScriptUI.newFont(String(fd.familyName), "REGULAR", size);
                    if (fnt) return fnt;
                }
            } catch (eFamReg) {}

            return null;
        }

        function updatePreviewFromItem(it) {
            if (!it || !it._fontData) return;
            var fd = it._fontData;
            previewTxt.text = "Sample preview: " + fd.label + "   |   AaBb 123 The Quick Brown Fox";
            try {
                var headFont = makePreviewFont(fd, 16);
                if (headFont) previewTxt.graphics.font = headFont;
            } catch (ePrev) {}
            applyCompPreviewFont(fd);
            applyCompPreviewLayerFont(fd);
        }

        function clearGroupChildren(grp) {
            if (!grp) return;
            while (grp.children && grp.children.length > 0) {
                grp.remove(grp.children[0]);
            }
        }

        function appendUniqueFontData(arr, seen, fd) {
            if (!fd || !fd.postScriptName) return;
            var k = String(fd.postScriptName).toLowerCase();
            if (seen[k]) return;
            seen[k] = true;
            arr.push(fd);
        }

        function collectSampleFonts() {
            var out = [];
            var seen = {};

            var fromAvailable = selectionToArray(availableList.selection);
            for (var i = 0; i < fromAvailable.length; i++) {
                appendUniqueFontData(out, seen, fromAvailable[i]._fontData);
            }

            if (out.length < 1) {
                var fromSelected = selectionToArray(selectedList.selection);
                for (var j = 0; j < fromSelected.length; j++) {
                    appendUniqueFontData(out, seen, fromSelected[j]._fontData);
                }
            }

            if (out.length < 1) {
                var maxFallback = Math.min(6, selectedList.items.length || 0);
                for (var k = 0; k < maxFallback; k++) {
                    appendUniqueFontData(out, seen, selectedList.items[k]._fontData);
                }
            }

            return out;
        }

        function renderSampleRows() {
            clearGroupChildren(sampleListCol);

            var sampleFonts = collectSampleFonts();
            if (sampleFonts.length < 1) {
                sampleListCol.add("statictext", undefined, "Select one or more fonts to preview them here.");
                try {
                    samplePanel.layout.layout(true);
                    fontPanel.layout.layout(true);
                    dlg.layout.layout(true);
                    dlg.update();
                } catch (eLayoutEmpty) {}
                return;
            }

            var maxShow = Math.min(sampleFonts.length, 6);
            for (var i = 0; i < maxShow; i++) {
                var fd = sampleFonts[i];
                var rowGrp = sampleListCol.add("group");
                rowGrp.orientation = "row";
                rowGrp.alignChildren = ["left", "center"];
                rowGrp.alignment = ["fill", "top"];

                var rowName = rowGrp.add("statictext", undefined, fd.label + "  |  ");
                rowName.preferredSize = [220, 24];

                var rowSample = rowGrp.add("statictext", undefined, "AaBb 123 The Quick Brown Fox");
                try {
                    var bodyFont = makePreviewFont(fd, 18);
                    if (bodyFont) rowSample.graphics.font = bodyFont;
                } catch (eRow) {}
            }

            if (sampleFonts.length > maxShow) {
                sampleListCol.add("statictext", undefined, "+" + String(sampleFonts.length - maxShow) + " more selected...");
            }

            try {
                samplePanel.layout.layout(true);
                fontPanel.layout.layout(true);
                dlg.layout.layout(true);
                dlg.update();
            } catch (eLayout) {}
        }

        function refreshSelectedList() {
            selectedList.removeAll();
            for (var i = 0; i < allFonts.length; i++) {
                var fd = allFonts[i];
                var key = String(fd.postScriptName).toLowerCase();
                if (!selectedMap[key]) continue;
                var it = selectedList.add("item", fd.label);
                it._fontData = fd;
            }
            updateSelectedCountLabel();
            renderSampleRows();
            syncSystemPreviewIfOpened();
        }

        function refreshAvailableList() {
            availableList.removeAll();
            var q = String(searchEdit.text || "").toLowerCase().replace(/^\s+|\s+$/g, "");
            for (var i = 0; i < allFonts.length; i++) {
                var fd = allFonts[i];
                if (q) {
                    var hay = (String(fd.label || "") + " " + String(fd.postScriptName || "")).toLowerCase();
                    if (hay.indexOf(q) === -1) continue;
                }
                var it = availableList.add("item", fd.label);
                it._fontData = fd;
            }
            if (availableList.items.length > 0) availableList.selection = availableList.items[0];
            updatePreviewFromItem(availableList.selection);
            renderSampleRows();
            syncSystemPreviewIfOpened();
        }

        function addSelectionFromAvailable() {
            var sel = selectionToArray(availableList.selection);
            if (sel.length < 1) return;
            for (var i = 0; i < sel.length; i++) {
                var fd = sel[i]._fontData;
                if (!fd) continue;
                selectedMap[String(fd.postScriptName).toLowerCase()] = true;
            }
            refreshSelectedList();
        }

        function removeSelectionFromSelected() {
            var sel = selectionToArray(selectedList.selection);
            if (sel.length < 1) return;
            for (var i = 0; i < sel.length; i++) {
                var fd = sel[i]._fontData;
                if (!fd) continue;
                delete selectedMap[String(fd.postScriptName).toLowerCase()];
            }
            refreshSelectedList();
        }

        searchEdit.onChanging = refreshAvailableList;
        aeGridPreviewBtn.onClick = function () {
            var sampleFonts = collectFontsForExternalPreview(20);
            buildAEGridPreview(sampleFonts);
        };
        sysPreviewBtn.onClick = function () {
            var sampleFonts = collectFontsForExternalPreview(20);
            updateSystemFontPreview(sampleFonts, true);
        };
        availableList.onChange = function () {
            updatePreviewFromItem(availableList.selection);
            renderSampleRows();
            syncSystemPreviewIfOpened();
        };
        selectedList.onChange = function () {
            updatePreviewFromItem(selectedList.selection);
            renderSampleRows();
            syncSystemPreviewIfOpened();
        };
        addBtn.onClick = addSelectionFromAvailable;
        removeBtn.onClick = removeSelectionFromSelected;
        clearAllBtn.onClick = function () {
            selectedMap = {};
            refreshSelectedList();
        };

        availableList.onDoubleClick = addSelectionFromAvailable;
        selectedList.onDoubleClick = removeSelectionFromSelected;

        refreshAvailableList();
        refreshSelectedList();
        renderSampleRows();

        var notes = dlg.add("statictext", undefined, "Live preview: selecting a font also previews it on your selected text layer in comp.\nUse Font Index slider after Apply: 0 = first selected font, 1 = second, 2 = third, etc.", { multiline: true });
        notes.alignment = ["left", "top"];

        var bottom = dlg.add("group");
        bottom.orientation = "row";
        bottom.alignment = ["right", "top"];
        var okBtn = bottom.add("button", undefined, "Apply", { name: "ok" });
        var cancelBtn = bottom.add("button", undefined, "Cancel", { name: "cancel" });

        okBtn.onClick = function () {
            var fonts = [];
            for (var i = 0; i < allFonts.length; i++) {
                var fd = allFonts[i];
                if (selectedMap[String(fd.postScriptName).toLowerCase()]) {
                    fonts.push(String(fd.postScriptName));
                }
            }

            if (fonts.length < 1) {
                alert("Select at least one font.");
                return;
            }

            dlg._result = {
                fonts: fonts
            };
            restoreCompPreviewState();
            cleanupCompPreviewLayer();
            dlg.close(1);
        };

        cancelBtn.onClick = function () {
            restoreCompPreviewState();
            cleanupCompPreviewLayer();
            dlg.close(0);
        };

        if (dlg.show() !== 1) {
            restoreCompPreviewState();
            cleanupCompPreviewLayer();
            return null;
        }
        return dlg._result || null;
    }

    function getLayerSourceTextProperty(layer) {
        if (!layer) return null;
        try {
            var p = layer.property("Source Text");
            if (p) return p;
        } catch (e1) {}
        try {
            var tp = layer.property("ADBE Text Properties");
            if (tp) {
                var td = tp.property("ADBE Text Document");
                if (td) return td;
            }
        } catch (e2) {}
        return null;
    }

    function getLayerEffectsGroup(layer) {
        if (!layer) return null;
        try {
            var eg = layer.property("ADBE Effect Parade");
            if (eg) return eg;
        } catch (e1) {}
        try {
            return layer.property("Effects");
        } catch (e2) {
            return null;
        }
    }

    function getSliderEffectByName(layer, sliderName) {
        var effectGroup = getLayerEffectsGroup(layer);
        if (!effectGroup) return null;
        try {
            var fx = effectGroup.property(sliderName);
            if (fx && fx.matchName === "ADBE Slider Control") return fx;
        } catch (e) {}
        return null;
    }

    function ensureSliderEffectByName(layer, sliderName) {
        if (!layer) return false;

        if (getSliderEffectByName(layer, sliderName)) return true;

        var effectGroup = getLayerEffectsGroup(layer);
        if (!effectGroup) return false;

        try {
            var created = effectGroup.addProperty("ADBE Slider Control");
            created.name = sliderName;
        } catch (eCreate) {
            return false;
        }

        return !!getSliderEffectByName(layer, sliderName);
    }

    function getSliderValueProperty(layer, sliderName) {
        var sliderFx = getSliderEffectByName(layer, sliderName);
        if (!sliderFx) return null;
        try {
            return sliderFx.property("ADBE Slider Control-0001");
        } catch (eNamed) {}
        try {
            return sliderFx.property(1);
        } catch (eIndex) {
            return null;
        }
    }

    function removeEffectByName(layer, effectName) {
        var effectGroup = getLayerEffectsGroup(layer);
        if (!effectGroup) return;
        try {
            var fx = effectGroup.property(effectName);
            if (fx) fx.remove();
        } catch (e) {}
    }

    function applyFontLoopToSelectedTextLayer() {
        var comp = getActiveComp();
        if (!comp) return;

        var selected = comp.selectedLayers;
        if (!selected || selected.length < 1) {
            alert("Select at least one text layer first.");
            return;
        }

        var layerIndices = [];
        for (var iSel = 0; iSel < selected.length; iSel++) {
            try {
                if (!selected[iSel]) continue;
                if (getLayerSourceTextProperty(selected[iSel])) {
                    layerIndices.push(selected[iSel].index);
                }
            } catch (eIsText) {}
        }
        if (layerIndices.length < 1) {
            alert("Selected layers do not contain text layers.");
            return;
        }

        var currentFontName = "";
        try {
            var firstLayer = comp.layer(layerIndices[0]);
            var st0 = getLayerSourceTextProperty(firstLayer);
            if (st0) {
                currentFontName = String(st0.value.font || "");
            }
        } catch (eFont) {}

        var settings = showFontLoopSettingsDialog(currentFontName);
        if (!settings) return;

        app.beginUndoGroup("Apply Font Loop");
        try {
            var fontParts = [];
            for (var iF = 0; iF < settings.fonts.length; iF++) {
                fontParts.push("\"" + escapeForExpressionString(settings.fonts[iF]) + "\"");
            }
            var fontsExpr = "[" + fontParts.join(", ") + "]";

            var expr = "var fontArray = " + fontsExpr + ";\n";
            expr += "if (!fontArray || fontArray.length < 1) {\n";
            expr += "  value;\n";
            expr += "} else {\n";
            expr += "  var raw = effect('Font Index')('Slider');\n";
            expr += "  var v = Math.floor(raw);\n";
            expr += "  if (isNaN(v)) v = 0;\n";
            expr += "  v = ((v % fontArray.length) + fontArray.length) % fontArray.length;\n";
            expr += "  style.setFont(fontArray[v]).setText(value);\n";
            expr += "}";

            var appliedCount = 0;
            var firstErr = "";
            for (var iLayer = 0; iLayer < layerIndices.length; iLayer++) {
                try {
                    var layer = comp.layer(layerIndices[iLayer]);
                    if (!layer) continue;

                    var haveIndex = ensureSliderEffectByName(layer, "Font Index");
                    // Keep this tool Counter-like: one slider controls selected fonts.
                    removeEffectByName(layer, "Font Speed");
                    removeEffectByName(layer, "Font Offset");

                    var indexSlider = getSliderValueProperty(layer, "Font Index");
                    if (!haveIndex || !indexSlider) {
                        throw new Error("Failed to create/get FONT sliders.");
                    }

                    // Only initialize on apply; user can then scrub/keyframe like Counter.
                    indexSlider.setValue(0);

                    var sourceTextProp = getLayerSourceTextProperty(layer);
                    if (!sourceTextProp) throw new Error("Source Text property unavailable.");
                    sourceTextProp.expression = expr;
                    sourceTextProp.expressionEnabled = true;
                    appliedCount++;
                } catch (eLayerApply) {
                    if (!firstErr) firstErr = "Layer " + (iLayer + 1) + ": " + eLayerApply.toString();
                }
            }

            if (appliedCount < 1) {
                alert("Font loop could not be applied.\n" + (firstErr || "Unknown error"));
                return;
            }
        } catch (e) {
            alert("Font loop failed: " + e.toString());
        }
        app.endUndoGroup();
    }

    function applyDropifyPresetAtLayerStarts(comp, layers, presetFile, undoLabel) {
        var targets = snapshotLayerArray(layers);
        if (!comp || !targets || targets.length === 0 || !presetFile || !presetFile.exists) return false;

        var originalTime = comp.time;
        app.beginUndoGroup(undoLabel || "Apply Dropify");
        try {
            for (var i = 0; i < targets.length; i++) {
                var layer = targets[i];
                var layerStart = layer.inPoint;
                for (var j = 0; j < targets.length; j++) {
                    try { targets[j].selected = false; } catch (eSelOff) {}
                }
                try { layer.selected = true; } catch (eSelOn) {}
                setCompTimeSafe(comp, layerStart);
                layer.applyPreset(presetFile);
            }
            for (var r = 0; r < targets.length; r++) {
                try { targets[r].selected = true; } catch (eSelRestore) {}
            }
            return true;
        } catch (e) {
            alert("Apply Dropify failed: " + e.toString());
            return false;
        } finally {
            try { comp.time = originalTime; } catch (eTime) {}
            app.endUndoGroup();
        }
    }

    function applyDropifyPresetToPlayheadAdjustment(comp, presetFile, frameCount, referenceLayer) {
        if (!comp || !presetFile || !presetFile.exists) return false;

        var nFrames = Math.max(1, frameCount || 6);
        var frameDur = Math.max(1 / 120, comp.frameDuration);
        var originalTime = comp.time;
        var selectedLayers = comp.selectedLayers;
        var adj = null;

        try {
            var t = comp.time;
            var compStart = 0;
            try { compStart = comp.displayStartTime; } catch (eStart) { compStart = 0; }
            var compEnd = compStart + Math.max(frameDur, comp.duration);

            var inT = Math.max(compStart, t);
            var outT = Math.min(compEnd, inT + (nFrames * frameDur));
            if (referenceLayer) {
                try {
                    inT = Math.max(compStart, referenceLayer.inPoint);
                    outT = Math.min(compEnd, referenceLayer.outPoint);
                } catch (eReferenceTiming) {}
            }
            if (outT <= inT) outT = inT + frameDur;

            adj = comp.layers.addSolid([0.5, 0.5, 0.5], "Dropify_Preset_ADJ", comp.width, comp.height, comp.pixelAspect);
            adj.adjustmentLayer = true;
            normalizeLayerToCompFrame(adj, comp);

            adj.startTime = referenceLayer ? referenceLayer.startTime : inT;
            try { adj.inPoint = inT; } catch (eIn) {}
            try { adj.outPoint = outT; } catch (eOut) {}
            if (referenceLayer) {
                try { adj.moveBefore(referenceLayer); } catch (eMoveReference) {}
            }

            for (var i = 0; i < selectedLayers.length; i++) {
                try { selectedLayers[i].selected = false; } catch (eSelOff) {}
            }
            try { adj.selected = true; } catch (eSelAdj) {}

            setCompTimeSafe(comp, inT);
            adj.applyPreset(presetFile);

            return true;
        } catch (e) {
            alert("Failed to apply preset to adjustment layer:\n" + e.toString());
            return false;
        } finally {
            try { comp.time = originalTime; } catch (eTime) {}
            try { if (adj) adj.selected = false; } catch (eAdjSelOff) {}
            for (var r = 0; r < selectedLayers.length; r++) {
                try { selectedLayers[r].selected = true; } catch (eSelRestore) {}
            }
        }
    }

    function openDropifyWindow() {
        if (dropifyWindowRef && dropifyWindowRef instanceof Window) {
            try {
                dropifyWindowRef.show();
                dropifyWindowRef.active = true;
                if (dropifySearchEditRef) dropifySearchEditRef.active = true;
                return;
            } catch (eReuse) {
                dropifyWindowRef = null;
                dropifySearchEditRef = null;
            }
        }

        var w = new Window("palette", "Dropify");
        w.orientation = "column";
        w.alignChildren = ["fill", "top"];
        w.margins = 10;
        w.minimumSize = [560, 470];
        w.maximumSize = [560, 470];

        var fileManagerGroup = w.add("group");
        fileManagerGroup.orientation = "column";
        fileManagerGroup.alignChildren = ["fill", "top"];
        fileManagerGroup.margins = 10;

        var presetList = [];
        var mediaList = [];
        var searchFolders = [];
        var isSearchView = false;
        var currentRoom = "preset";

        function normalizePathKey(pathValue) {
            return String(pathValue || "").toLowerCase().replace(/\\/g, "/");
        }

        // ExtendScript can expose URL-escaped names from some Adobe preset
        // folders (for example, "Adobe%20After%20Effects"). Decode only the
        // text shown in the UI; keep the real filesystem path unchanged.
        function displayPresetName(nameValue) {
            var text = String(nameValue || "");
            try {
                text = decodeURI(text);
            } catch (eDecodeName) {
                text = text.replace(/%20/gi, " ");
            }
            return text;
        }

        function isPresetPath(pathValue) {
            return getFileExtensionLower(String(pathValue || "")) === "ffx";
        }

        function getCurrentRoomList() {
            return currentRoom === "preset" ? presetList : mediaList;
        }

        function toArraySelection(sel) {
            if (!sel) return [];
            if (sel.length !== undefined) {
                var arr = [];
                for (var i = 0; i < sel.length; i++) arr.push(sel[i]);
                return arr;
            }
            return [sel];
        }

        function uniquePushPath(arr, pathValue) {
            if (!pathValue) return;
            var key = normalizePathKey(pathValue);
            for (var i = 0; i < arr.length; i++) {
                if (normalizePathKey(arr[i]) === key) return;
            }
            arr.push(pathValue);
        }

        function saveNamedList(section, listData) {
            app.settings.saveSetting(section, "count", listData.length.toString());
            for (var i = 0; i < listData.length; i += 1) {
                app.settings.saveSetting(section, "file_" + i + "_path", listData[i].path);
                app.settings.saveSetting(section, "file_" + i + "_name", listData[i].name);
            }
        }

        function loadNamedList(section) {
            var out = [];
            if (app.settings.haveSetting(section, "count")) {
                var count = parseInt(app.settings.getSetting(section, "count"), 10);
                for (var i = 0; i < count; i += 1) {
                    var pathKey = "file_" + i + "_path";
                    var nameKey = "file_" + i + "_name";
                    if (app.settings.haveSetting(section, pathKey) && app.settings.haveSetting(section, nameKey)) {
                        out.push({
                            path: app.settings.getSetting(section, pathKey),
                            name: app.settings.getSetting(section, nameKey)
                        });
                    }
                }
            }
            return out;
        }

        function saveCurrentRoomList() {
            if (currentRoom === "preset") saveNamedList("DropifyPresetList", presetList);
            else saveNamedList("DropifyMediaList", mediaList);
        }

        function loadSavedRooms() {
            var hasPreset = app.settings.haveSetting("DropifyPresetList", "count");
            var hasMedia = app.settings.haveSetting("DropifyMediaList", "count");

            if (hasPreset || hasMedia) {
                presetList = loadNamedList("DropifyPresetList");
                mediaList = loadNamedList("DropifyMediaList");
                return;
            }

            var legacy = loadNamedList("DropifyFileList");
            presetList = [];
            mediaList = [];
            for (var i = 0; i < legacy.length; i++) {
                if (isPresetPath(legacy[i].path)) presetList.push(legacy[i]);
                else mediaList.push(legacy[i]);
            }

            // One-time migration for existing users.
            saveNamedList("DropifyPresetList", presetList);
            saveNamedList("DropifyMediaList", mediaList);
        }

        function saveSearchFolders() {
            var section = "DropifySearchFolders";
            app.settings.saveSetting(section, "count", searchFolders.length.toString());
            for (var i = 0; i < searchFolders.length; i++) {
                app.settings.saveSetting(section, "folder_" + i, searchFolders[i]);
            }
        }

        function loadSearchFolders() {
            var section = "DropifySearchFolders";
            searchFolders = [];
            if (app.settings.haveSetting(section, "count")) {
                var count = parseInt(app.settings.getSetting(section, "count"), 10);
                for (var i = 0; i < count; i++) {
                    var key = "folder_" + i;
                    if (app.settings.haveSetting(section, key)) {
                        uniquePushPath(searchFolders, app.settings.getSetting(section, key));
                    }
                }
            }
        }

        function getSearchRoots() {
            var roots = [];

            try {
                var docs = Folder.myDocuments;
                if (docs && docs.exists) {
                    uniquePushPath(roots, docs.fsName + "/Adobe");
                    uniquePushPath(roots, docs.fsName + "/Adobe/After Effects 2024/User Presets");
                    uniquePushPath(roots, docs.fsName + "/Adobe/After Effects 2023/User Presets");
                    uniquePushPath(roots, docs.fsName + "/Adobe/After Effects 2022/User Presets");
                }
            } catch (eDocs) {}

            for (var i = 0; i < searchFolders.length; i++) {
                uniquePushPath(roots, searchFolders[i]);
            }

            for (var f = 0; f < presetList.length; f++) {
                try {
                    var ff = new File(presetList[f].path);
                    if (ff && ff.exists && ff.parent) uniquePushPath(roots, ff.parent.fsName);
                } catch (eParent) {}
            }

            return roots;
        }

        function findPresetFiles(query, maxResults) {
            var q = String(query || "").toLowerCase();
            var maxCount = Math.max(1, maxResults || 1000);
            var roots = getSearchRoots();
            var results = [];
            var seen = {};

            function addPresetFile(fileObj) {
                if (!fileObj || !fileObj.exists) return;
                var key = normalizePathKey(fileObj.fsName);
                if (seen[key]) return;
                seen[key] = true;

                var nameLower = String(fileObj.name || "").toLowerCase();
                if (q && nameLower.indexOf(q) < 0) return;

                results.push({ path: fileObj.fsName, name: fileObj.name });
            }

            for (var r = 0; r < roots.length; r++) {
                if (results.length >= maxCount) break;

                var rootFolder = new Folder(roots[r]);
                if (!rootFolder.exists) continue;

                var stack = [rootFolder];
                while (stack.length > 0 && results.length < maxCount) {
                    var folder = stack.pop();
                    var children = [];
                    try { children = folder.getFiles(); } catch (eRead) { children = []; }

                    for (var c = 0; c < children.length && results.length < maxCount; c++) {
                        var node = children[c];
                        if (!node) continue;
                        if (node instanceof Folder) {
                            stack.push(node);
                        } else {
                            try {
                                if (/\.ffx$/i.test(node.name)) addPresetFile(node);
                            } catch (eNode) {}
                        }
                    }
                }
            }

            return results;
        }

        function openPresetBrowser() {
            var browser = new Window("dialog", "Browse Animation Presets");
            browser.orientation = "column";
            browser.alignChildren = ["fill", "top"];
            browser.spacing = 7;
            browser.margins = 10;

            var pathText = browser.add("statictext", undefined, "Animation Presets", { truncate: "middle" });
            pathText.alignment = ["fill", "top"];
            pathText.helpTip = "Expandable preset folders and .ffx files";

            var navRow = browser.add("group");
            navRow.orientation = "row";
            navRow.alignChildren = ["left", "center"];
            navRow.spacing = 5;
            var chooseBtn = navRow.add("button", undefined, "Add Folder...");
            chooseBtn.preferredSize = [105, 23];
            var refreshBtn = navRow.add("button", undefined, "Refresh");
            refreshBtn.preferredSize = [70, 23];

            var browserList = browser.add("listbox", undefined, [], { numberOfColumns: 1, showHeaders: false });
            browserList.preferredSize = [500, 300];
            browserList.alignment = ["fill", "fill"];

            var browserStatus = browser.add("statictext", undefined, "Double-click a folder to open it.");
            browserStatus.alignment = ["fill", "top"];

            var browserBottom = browser.add("group");
            browserBottom.orientation = "row";
            browserBottom.alignment = ["right", "center"];
            var addSelectedBtn = browserBottom.add("button", undefined, "Add Selected");
            addSelectedBtn.preferredSize = [100, 24];
            var closeBrowserBtn = browserBottom.add("button", undefined, "Close", { name: "cancel" });
            closeBrowserBtn.preferredSize = [75, 24];

            var expandedFolders = {};
            var rootNodes = [];

            function addRootNode(label, folder) {
                if (!folder || !folder.exists) return;
                var key = normalizePathKey(folder.fsName);
                for (var i = 0; i < rootNodes.length; i++) {
                    if (normalizePathKey(rootNodes[i].folder.fsName) === key) return;
                }
                rootNodes.push({ name: label, folder: folder, root: true });
                expandedFolders[key] = true;
            }

            function buildDefaultRoots() {
                rootNodes = [];
                var appPresets = null;
                try { appPresets = new Folder(app.path + "/Support Files/Presets"); } catch (eAppPresets) {}
                addRootNode("Presets", appPresets);

                var userRoots = getSearchRoots();
                for (var i = 0; i < userRoots.length; i++) {
                    var candidate = null;
                    try { candidate = new Folder(userRoots[i]); } catch (eRoot) {}
                    if (!candidate || !candidate.exists) continue;
                    if (/User Presets/i.test(candidate.fsName)) addRootNode("User Presets", candidate);
                }
                if (rootNodes.length === 0) {
                    for (var j = 0; j < userRoots.length; j++) {
                        var fallback = null;
                        try { fallback = new Folder(userRoots[j]); } catch (eFallbackRoot) {}
                        if (fallback && fallback.exists) addRootNode(fallback.name, fallback);
                    }
                }
            }

            function getChildren(folder) {
                var entries = [];
                try { entries = folder.getFiles(); } catch (eReadTree) { entries = []; }
                var out = [];
                for (var i = 0; i < entries.length; i++) {
                    var entry = entries[i];
                    if (!entry) continue;
                    if (entry instanceof Folder || /\.ffx$/i.test(String(entry.name || ""))) out.push(entry);
                }
                out.sort(function (a, b) {
                    var aFolder = a instanceof Folder;
                    var bFolder = b instanceof Folder;
                    if (aFolder && !bFolder) return -1;
                    if (!aFolder && bFolder) return 1;
                    return String(a.name || "").toLowerCase() < String(b.name || "").toLowerCase() ? -1 : 1;
                });
                return out;
            }

            function addPresetToSavedList(fileObj) {
                if (!fileObj || !fileObj.exists || !/\.ffx$/i.test(fileObj.name)) return false;
                var key = normalizePathKey(fileObj.fsName);
                for (var i = 0; i < presetList.length; i++) {
                    if (normalizePathKey(presetList[i].path) === key) return false;
                }
                presetList.push({ path: fileObj.fsName, name: fileObj.name });
                saveNamedList("DropifyPresetList", presetList);
                if (currentRoom === "preset") renderSavedList();
                return true;
            }

            function renderTree() {
                browserList.removeAll();
                var folderCount = 0;
                var presetCount = 0;

                var rootTitle = browserList.add("item", "⌄  Animation Presets");
                rootTitle._treeRoot = true;

                function renderNode(node, depth) {
                    var key = normalizePathKey(node.folder.fsName);
                    var isExpanded = !!expandedFolders[key];
                    var indent = "";
                    for (var d = 0; d < depth; d++) indent += "    ";

                    var folderRow = browserList.add("item", indent + (isExpanded ? "⌄  " : "›  ") + displayPresetName(node.name));
                    folderRow._browserFolder = node.folder;
                    folderRow._browserNode = node;
                    folderCount++;

                    if (!isExpanded) return;
                    var children = getChildren(node.folder);
                    for (var ci = 0; ci < children.length; ci++) {
                        var child = children[ci];
                        if (child instanceof Folder) {
                            renderNode({ name: child.name, folder: child, root: false }, depth + 1);
                        } else {
                            var fileIndent = "";
                            for (var fd = 0; fd < depth + 1; fd++) fileIndent += "    ";
                            var presetRow = browserList.add("item", fileIndent + "fx  " + displayPresetName(child.name));
                            presetRow._browserFile = child;
                            presetCount++;
                        }
                    }
                }

                for (var ri = 0; ri < rootNodes.length; ri++) renderNode(rootNodes[ri], 0);
                pathText.text = rootNodes.length > 0 ? "Animation Presets  •  expandable folders" : "No preset roots found";
                browserStatus.text = folderCount + " folder(s), " + presetCount + " preset(s)";
                addSelectedBtn.enabled = false;
            }

            function addBrowserSelection() {
                var row = browserList.selection;
                var fileObj = row && row._browserFile;
                if (!fileObj) {
                    browserStatus.text = "Select an .ffx preset file.";
                    return;
                }
                if (addPresetToSavedList(fileObj)) {
                    browserStatus.text = "Added to Dropify: " + displayPresetName(fileObj.name);
                } else {
                    browserStatus.text = "Already saved in Dropify: " + displayPresetName(fileObj.name);
                }
            }

            browserList.onChange = function () {
                var row = browserList.selection;
                addSelectedBtn.enabled = !!(row && row._browserFile);
            };
            browserList.onDoubleClick = function () {
                var row = browserList.selection;
                if (row && row._browserFolder) {
                    var folderKey = normalizePathKey(row._browserFolder.fsName);
                    expandedFolders[folderKey] = !expandedFolders[folderKey];
                    renderTree();
                } else if (row && row._browserFile) {
                    addBrowserSelection();
                }
            };
            chooseBtn.onClick = function () {
                var chosen = Folder.selectDialog("Choose an Animation Presets folder");
                if (chosen) {
                    rootNodes = [];
                    expandedFolders = {};
                    addRootNode(chosen.name, chosen);
                    renderTree();
                }
            };
            refreshBtn.onClick = renderTree;
            addSelectedBtn.onClick = addBrowserSelection;
            closeBrowserBtn.onClick = function () { browser.close(); };

            buildDefaultRoots();
            if (rootNodes.length === 0) {
                var chosenRoot = Folder.selectDialog("Choose an Animation Presets folder");
                if (chosenRoot) addRootNode(chosenRoot.name, chosenRoot);
            }
            renderTree();
            try { browser.center(); } catch (eCenterBrowser) {}
            browser.show();
        }

        var btnGroup = fileManagerGroup.add("group");
        btnGroup.orientation = "row";
        var roomPresetBtn = btnGroup.add("button", undefined, "Presets");
        roomPresetBtn.preferredSize = [80, 25];
        var roomMediaBtn = btnGroup.add("button", undefined, "Media");
        roomMediaBtn.preferredSize = [80, 25];
        var playBtn = btnGroup.add("button", undefined, "Play");
        playBtn.preferredSize = [60, 25];
        playBtn.helpTip = "Play the selected media with the operating system's default player";
        var btnAdd = btnGroup.add("button", undefined, "Set Location");
        btnAdd.preferredSize = [90, 25];
        var btnRename = btnGroup.add("button", undefined, "Rename");
        btnRename.preferredSize = [90, 25];
        var btnDelete = btnGroup.add("button", undefined, "Delete");
        btnDelete.preferredSize = [90, 25];

        // Dropify maintenance tools: keep infrequent diagnostics inside the
        // Dropify window instead of adding more buttons to the home panel.
        var availabilityRow = fileManagerGroup.add("group");
        availabilityRow.orientation = "row";
        availabilityRow.alignChildren = ["left", "center"];
        availabilityRow.spacing = 5;
        var checkAvailabilityBtn = availabilityRow.add("button", undefined, "Check Files");
        checkAvailabilityBtn.preferredSize = [90, 23];
        checkAvailabilityBtn.helpTip = "Check whether saved media or presets still exist on disk";
        var cleanMissingBtn = availabilityRow.add("button", undefined, "Clean Missing");
        cleanMissingBtn.preferredSize = [100, 23];
        cleanMissingBtn.helpTip = "Delete unavailable saved media or presets from Dropify";
        var replaceEffectsBtn = availabilityRow.add("button", undefined, "Replace Effects");
        replaceEffectsBtn.preferredSize = [112, 23];
        replaceEffectsBtn.helpTip = "Select a missing effect and replace it with a browsed .ffx preset";
        var availabilityText = availabilityRow.add("statictext", undefined, "Not checked");
        availabilityText.preferredSize = [230, 23];
        var unavailableCount = 0;

        var searchRow = fileManagerGroup.add("group");
        searchRow.orientation = "row";
        searchRow.alignChildren = ["left", "center"];
        searchRow.spacing = 5;

        var searchEdit = searchRow.add("edittext", undefined, "");
        searchEdit.preferredSize = [170, 23];
        searchEdit.helpTip = "Search saved presets while typing, or press Enter to search the installed preset library";
        dropifySearchEditRef = searchEdit;

        var searchBtn = searchRow.add("button", undefined, "Search Presets");
        searchBtn.preferredSize = [80, 23];
        var browsePresetsBtn = searchRow.add("button", undefined, "Browse");
        browsePresetsBtn.preferredSize = [60, 23];
        var searchResetBtn = searchRow.add("button", undefined, "Saved");
        searchResetBtn.preferredSize = [55, 23];
        var addFolderBtn = searchRow.add("button", undefined, "+Folder");
        addFolderBtn.preferredSize = [60, 23];

        var listWrap = fileManagerGroup.add("group");
        listWrap.orientation = "row";
        listWrap.alignChildren = ["fill", "fill"];
        listWrap.spacing = 6;

        // Keep an invisible listbox as the selection compatibility layer for
        // the existing Dropify actions outside this window. The visible
        // surface below is a grid of buttons.
        var listBox = listWrap.add("listbox", undefined, [], { multiselect: true });
        listBox.preferredSize = [0, 0];
        listBox.minimumSize = [0, 0];
        listBox.maximumSize = [0, 0];
        listBox.visible = false;

        var gridViewport = listWrap.add("group");
        gridViewport.orientation = "column";
        gridViewport.alignChildren = ["fill", "top"];
        gridViewport.alignment = ["fill", "fill"];
        gridViewport.spacing = 4;

        var listScroll = listWrap.add("scrollbar", undefined, 0, 0, 1);
        // Pagination replaces the old tall scrollbar so saved media remain
        // reachable even when the list grows beyond the first grid.
        listScroll.preferredSize = [0, 0];
        listScroll.minimumSize = [0, 0];
        listScroll.maximumSize = [0, 0];
        listScroll.visible = false;

        var pageNavRow = fileManagerGroup.add("group");
        pageNavRow.orientation = "row";
        pageNavRow.alignChildren = ["center", "center"];
        pageNavRow.alignment = ["center", "top"];
        pageNavRow.spacing = 6;
        var prevPageBtn = pageNavRow.add("button", undefined, "‹ Prev");
        prevPageBtn.preferredSize = [72, 23];
        var pageText = pageNavRow.add("statictext", undefined, "Page 1 / 1");
        pageText.preferredSize = [82, 23];
        pageText.justify = "center";
        var nextPageBtn = pageNavRow.add("button", undefined, "Next ›");
        nextPageBtn.preferredSize = [72, 23];

        var gridColumns = 4;
        var gridCellW = 104;
        var gridCellH = 42;
        var gridPageRows = 7;
        var currentPage = 0;
        var selectedGridIndices = [];
        var lastGridClickIndex = -1;
        var lastGridClickTime = 0;
        var dropifySelectionProxy = { selection: null };

        // Keep the public Dropify selection independent from ScriptUI's
        // hidden listbox selection, which can be stale on some AE builds.
        dropifyList = dropifySelectionProxy;

        function isGridIndexSelected(index) {
            for (var i = 0; i < selectedGridIndices.length; i++) {
                if (selectedGridIndices[i] === index) return true;
            }
            return false;
        }

        function removeGridSelection(index) {
            for (var i = selectedGridIndices.length - 1; i >= 0; i--) {
                if (selectedGridIndices[i] === index) selectedGridIndices.splice(i, 1);
            }
        }

        function syncListBoxSelection() {
            var selectedItems = [];
            for (var i = 0; i < selectedGridIndices.length; i++) {
                var idx = selectedGridIndices[i];
                if (listBox.items && idx >= 0 && idx < listBox.items.length) {
                    selectedItems.push(listBox.items[idx]);
                }
            }

            try {
                if (selectedItems.length === 0) listBox.selection = null;
                else if (selectedItems.length === 1) listBox.selection = selectedItems[0];
                else listBox.selection = selectedItems;
            } catch (eSelection) {
                try { listBox.selection = selectedItems.length > 0 ? selectedItems[0] : null; } catch (eSingleSelection) {}
            }

            if (selectedItems.length === 0) dropifySelectionProxy.selection = null;
            else if (selectedItems.length === 1) dropifySelectionProxy.selection = selectedItems[0];
            else dropifySelectionProxy.selection = selectedItems;
        }

        function selectGridIndex(index, additive) {
            if (!additive) selectedGridIndices = [];
            if (additive && isGridIndexSelected(index)) removeGridSelection(index);
            else selectedGridIndices.push(index);
            syncListBoxSelection();
            renderGrid();
            updateRoomUi();
        }

        function displayGridName(name) {
            var text = String(name || "Item");
            var maxChars = 17;
            if (text.length > maxChars) text = text.substring(0, maxChars - 3) + "...";
            return text;
        }

        function renderGrid() {
            while (gridViewport.children && gridViewport.children.length > 0) {
                try { gridViewport.remove(gridViewport.children[0]); } catch (eRemoveChild) { break; }
            }

            var total = listBox.items ? listBox.items.length : 0;
            var pageSize = gridColumns * gridPageRows;
            var pageCount = Math.max(1, Math.ceil(total / pageSize));
            currentPage = Math.max(0, Math.min(pageCount - 1, currentPage));
            var pageStart = currentPage * pageSize;
            var pageEnd = Math.min(total, pageStart + pageSize);
            var pageRows = Math.max(1, Math.ceil(Math.max(0, pageEnd - pageStart) / gridColumns));

            pageText.text = "Page " + (currentPage + 1) + " / " + pageCount;
            prevPageBtn.enabled = currentPage > 0;
            nextPageBtn.enabled = currentPage < (pageCount - 1);

            for (var rowIndex = 0; rowIndex < pageRows; rowIndex++) {
                var row = gridViewport.add("group");
                row.orientation = "row";
                row.alignChildren = ["fill", "fill"];
                row.alignment = ["fill", "top"];
                row.spacing = 3;

                for (var col = 0; col < gridColumns; col++) {
                    var itemIndex = pageStart + (rowIndex * gridColumns) + col;
                    if (itemIndex >= pageEnd) break;

                    var item = listBox.items[itemIndex];
                    var isSelected = isGridIndexSelected(itemIndex);
                    var label = (isSelected ? "✓ " : "") + displayGridName(item.fileName || item.text);
                    var button = row.add("button", undefined, label);
                    button.preferredSize = [gridCellW, gridCellH];
                    button.minimumSize = [gridCellW, gridCellH];
                    button.maximumSize = [gridCellW, gridCellH];
                    button.helpTip = item.filePath || item.text || "";
                    button._gridIndex = itemIndex;

                    (function (gridButton, gridItem, gridIndex) {
                        gridButton.onClick = function () {
                            var now = new Date().getTime();
                            var additive = false;
                            try {
                                additive = !!ScriptUI.environment.keyboardState.shiftKey ||
                                    !!ScriptUI.environment.keyboardState.ctrlKey;
                            } catch (eKeys) {}

                            selectGridIndex(gridIndex, additive);

                            if (lastGridClickIndex === gridIndex && (now - lastGridClickTime) < 450) {
                                activateSelectedItem();
                                lastGridClickIndex = -1;
                                lastGridClickTime = 0;
                            } else {
                                lastGridClickIndex = gridIndex;
                                lastGridClickTime = now;
                            }
                        };
                    })(button, item, itemIndex);
                }

                while (row.children && row.children.length < gridColumns) {
                    var spacer = row.add("statictext", undefined, "");
                    spacer.preferredSize = [gridCellW, gridCellH];
                    spacer.minimumSize = [gridCellW, gridCellH];
                    spacer.maximumSize = [gridCellW, gridCellH];
                }
            }

            try { w.layout.layout(true); } catch (eLayoutGrid) {}
        }

        function syncDropifyScrollbar(resetTop) {
            if (resetTop) currentPage = 0;
            renderGrid();
        }

        prevPageBtn.onClick = function () {
            if (currentPage > 0) {
                currentPage--;
                renderGrid();
            }
        };

        nextPageBtn.onClick = function () {
            var total = listBox.items ? listBox.items.length : 0;
            var pageSize = gridColumns * gridPageRows;
            var pageCount = Math.max(1, Math.ceil(total / pageSize));
            if (currentPage < pageCount - 1) {
                currentPage++;
                renderGrid();
            }
        };

        function updateRoomUi() {
            var isPresetRoom = (currentRoom === "preset");
            roomPresetBtn.enabled = !isPresetRoom;
            roomMediaBtn.enabled = isPresetRoom;
            searchBtn.visible = isPresetRoom;
            browsePresetsBtn.visible = isPresetRoom;
            addFolderBtn.visible = isPresetRoom;
            playBtn.visible = !isPresetRoom;
            playBtn.enabled = !isPresetRoom && selectedGridIndices.length > 0;
            cleanMissingBtn.enabled = !isSearchView && unavailableCount > 0;
            searchEdit.helpTip = isPresetRoom
                ? "Search saved presets while typing, or press Enter to search the installed preset library"
                : "Filter saved media by name";
            if (isPresetRoom) {
                btnAdd.helpTip = "Add .ffx preset path to saved list";
            } else {
                btnAdd.helpTip = "Add image/video/audio path to saved list";
            }
            try { w.layout.layout(true); } catch (eLayoutRoom) {}
        }

        function switchRoom(nextRoom) {
            if (nextRoom !== "preset" && nextRoom !== "media") return;
            currentRoom = nextRoom;
            isSearchView = false;
            searchEdit.text = "";
            updateRoomUi();
            renderSavedList();
            try { gridViewport.active = true; } catch (eActiveRoom) {}
        }

        btnAdd.onClick = function () {
            var file = null;
            if (currentRoom === "preset") file = File.openDialog("Select an After Effects preset (.ffx)", "*.ffx");
            else file = File.openDialog("Select an image, video or audio file");
            if (file === null) return;
            if (!file.exists) {
                alert("Selected file does not exist.");
                return;
            }

            var fileExtension = getFileExtensionLower(file.name);
            if (currentRoom === "preset" && fileExtension !== "ffx") {
                alert("Presets room accepts only .ffx files.");
                return;
            }
            if (currentRoom === "media" && fileExtension === "ffx") {
                alert("Media room is for image/video/audio. Use Presets room for .ffx files.");
                return;
            }

            var filePath = file.fsName;
            var roomList = getCurrentRoomList();
            for (var i = 0; i < roomList.length; i += 1) {
                if (normalizePathKey(roomList[i].path) === normalizePathKey(filePath)) {
                    alert("This file has already been registered.");
                    return;
                }
            }

            roomList.push({ path: filePath, name: file.name });
            renderSavedList();
            saveCurrentRoomList();
        };

        function renderList(items, markAsSearch) {
            listBox.removeAll();
            selectedGridIndices = [];
            lastGridClickIndex = -1;
            lastGridClickTime = 0;
            for (var i = 0; i < items.length; i += 1) {
                var it = items[i];
                var item = listBox.add("item", displayPresetName(it.name));
                item.filePath = it.path;
                item.fileName = displayPresetName(it.name);
                item.isSearchResult = !!markAsSearch;
                try { item.fileObj = new File(it.path); } catch (eFileObj) { item.fileObj = null; }
            }
            isSearchView = !!markAsSearch;
            syncDropifyScrollbar(true);
            syncListBoxSelection();
            updateRoomUi();
            try { gridViewport.active = true; } catch (eActiveRender) {}
            try { w.layout.layout(true); } catch (eLayoutRender) {}
        }

        function renderSavedList() {
            renderList(getCurrentRoomList(), false);
            unavailableCount = 0;
            availabilityText.text = "Not checked";
            cleanMissingBtn.enabled = false;
        }

        function getUnavailableSavedEntries() {
            var unavailable = [];
            if (isSearchView) return unavailable;
            var roomList = getCurrentRoomList();
            for (var i = 0; i < roomList.length; i++) {
                var entry = roomList[i];
                var exists = false;
                try { exists = !!entry.path && new File(entry.path).exists; } catch (eExists) {}
                if (!exists) unavailable.push({ entry: entry, index: i });
            }
            return unavailable;
        }

        function openDropifyUnavailableResolver() {
            var resolver = new Window("dialog", "Dropify — Replace Unavailable File");
            resolver.orientation = "column";
            resolver.alignChildren = ["fill", "top"];
            resolver.spacing = 7;
            resolver.margins = 12;

            var title = resolver.add("statictext", undefined, "Replace an unavailable Dropify item");
            title.alignment = ["fill", "top"];
            var info = resolver.add("statictext", undefined,
                currentRoom === "preset" ?
                    "Select a missing .ffx preset, browse for its replacement, and update Dropify." :
                    "Select a missing media file, browse for its replacement, and update Dropify.");
            info.alignment = ["fill", "top"];

            var missingList = resolver.add("listbox", undefined, [], { multiselect: false });
            missingList.preferredSize = [520, 150];
            missingList.alignment = ["fill", "top"];

            var status = resolver.add("statictext", undefined, "Checking saved Dropify items...");
            status.alignment = ["fill", "top"];

            var buttons = resolver.add("group");
            buttons.orientation = "row";
            buttons.alignment = ["right", "center"];
            var rescanBtn = buttons.add("button", undefined, "Rescan");
            rescanBtn.preferredSize = [80, 24];
            var browseBtn = buttons.add("button", undefined, "Browse Replacement");
            browseBtn.preferredSize = [135, 24];
            var closeBtn = buttons.add("button", undefined, "Close", { name: "cancel" });
            closeBtn.preferredSize = [80, 24];

            function getMissing() {
                return getUnavailableSavedEntries();
            }

            function renderMissing() {
                missingList.removeAll();
                var missing = getMissing();
                if (missing.length === 0) {
                    var noneRow = missingList.add("item", "No unavailable items detected.");
                    noneRow.enabled = false;
                    missingList.enabled = false;
                    browseBtn.enabled = false;
                    status.text = "All saved " + (currentRoom === "preset" ? "presets" : "media") + " are available.";
                    return;
                }

                missingList.enabled = true;
                browseBtn.enabled = true;
                for (var i = 0; i < missing.length; i++) {
                    var row = missingList.add("item",
                        displayPresetName(missing[i].entry.name) + "  —  " + missing[i].entry.path);
                    row._unavailableEntry = missing[i].entry;
                    row._unavailableIndex = missing[i].index;
                }
                status.text = missing.length + " unavailable item(s). Select one and browse for a replacement.";
            }

            rescanBtn.onClick = renderMissing;
            browseBtn.onClick = function () {
                var row = missingList.selection;
                if (!row || !row._unavailableEntry) {
                    alert("Select an unavailable item first.");
                    return;
                }

                var replacement = null;
                if (currentRoom === "preset") {
                    replacement = File.openDialog(
                        "Choose a replacement After Effects preset (.ffx)",
                        "*.ffx"
                    );
                    if (replacement && getFileExtensionLower(replacement.name) !== "ffx") {
                        alert("Please choose an .ffx preset.");
                        return;
                    }
                } else {
                    replacement = File.openDialog("Choose a replacement media file");
                }
                if (!replacement || !replacement.exists) return;

                var oldName = row._unavailableEntry.name;
                if (!confirm(
                    "Replace this unavailable Dropify item?\n\n" +
                    oldName + "\n\nWith:\n" + replacement.name
                )) return;

                row._unavailableEntry.path = replacement.fsName;
                row._unavailableEntry.name = replacement.name;
                saveCurrentRoomList();
                renderSavedList();
                renderMissing();
                status.text = "Replacement saved: " + displayPresetName(replacement.name);
            };

            closeBtn.onClick = function () { resolver.close(); };
            renderMissing();
            try { resolver.center(); } catch (eCenterUnavailableResolver) {}
            resolver.show();
        }

        function checkSavedAvailability(showDetails) {
            if (isSearchView) {
                alert("Click Saved before checking registered Dropify files.");
                return [];
            }

            var unavailable = getUnavailableSavedEntries();
            unavailableCount = unavailable.length;
            cleanMissingBtn.enabled = unavailableCount > 0;
            if (unavailable.length === 0) {
                availabilityText.text = "All saved files are available";
                if (showDetails) alert("All saved " + (currentRoom === "preset" ? "presets" : "media") + " are available.");
                return unavailable;
            }

            availabilityText.text = unavailable.length + " unavailable file(s)";
            if (showDetails) {
                var lines = ["Unavailable saved files:\n"];
                for (var i = 0; i < Math.min(unavailable.length, 40); i++) {
                    lines.push("• " + unavailable[i].entry.name);
                    lines.push("  " + unavailable[i].entry.path);
                }
                if (unavailable.length > 40) lines.push("• ...and " + (unavailable.length - 40) + " more");
                alert(lines.join("\n"));
            }
            return unavailable;
        }

        function runPresetSearch() {
            var query = trimString(searchEdit.text || "");
            if (!query) {
                alert("Type a preset name to search (example: smooth, glow, shake).\nThen press Enter or click Search Presets.");
                return;
            }

            var results = findPresetFiles(query, 1000);
            if (results.length === 0) {
                alert("No .ffx preset found for: " + query + "\nYou can add a custom folder with +Folder.");
                return;
            }

            renderList(results, true);
        }

        searchBtn.onClick = function () {
            if (currentRoom !== "preset") return;
            runPresetSearch();
        };

        browsePresetsBtn.onClick = function () {
            if (currentRoom === "preset") openPresetBrowser();
        };

        searchEdit.onChanging = function () {
            // Keep live behavior lightweight: only filter active saved list while typing.
            if (currentRoom === "preset" && isSearchView) return;
            var q = trimString(searchEdit.text || "").toLowerCase();
            if (!q) {
                renderSavedList();
                return;
            }

            var filtered = [];
            var roomList = getCurrentRoomList();
            for (var i = 0; i < roomList.length; i++) {
                if (String(roomList[i].name || "").toLowerCase().indexOf(q) >= 0) filtered.push(roomList[i]);
            }
            renderList(filtered, false);
        };

        // AE-like workflow: type a preset name and press Enter to search the
        // installed preset folders, without leaving the Dropify window.
        searchEdit.onEnter = function () {
            if (currentRoom === "preset") runPresetSearch();
        };

        searchResetBtn.onClick = function () {
            searchEdit.text = "";
            isSearchView = false;
            renderSavedList();
        };

        addFolderBtn.onClick = function () {
            if (currentRoom !== "preset") return;
            var folder = Folder.selectDialog("Select a folder to include in Dropify preset search");
            if (!folder) return;
            uniquePushPath(searchFolders, folder.fsName);
            saveSearchFolders();
        };

        checkAvailabilityBtn.onClick = function () {
            checkSavedAvailability(true);
        };

        cleanMissingBtn.onClick = function () {
            var unavailable = checkSavedAvailability(false);
            if (unavailable.length === 0) {
                alert("There are no unavailable saved files to delete.");
                return;
            }
            var kind = currentRoom === "preset" ? "presets" : "media";
            if (!confirm("Delete " + unavailable.length + " unavailable saved " + kind + " from Dropify?")) return;

            var roomList = getCurrentRoomList();
            for (var i = unavailable.length - 1; i >= 0; i--) {
                var index = unavailable[i].index;
                if (index >= 0 && index < roomList.length) roomList.splice(index, 1);
            }
            renderSavedList();
            saveCurrentRoomList();
            availabilityText.text = "Removed " + unavailable.length + " unavailable file(s)";
        };

        replaceEffectsBtn.onClick = function () {
            openDropifyUnavailableResolver();
        };

        roomPresetBtn.onClick = function () { switchRoom("preset"); };
        roomMediaBtn.onClick = function () { switchRoom("media"); };

        function activateSelectedItem() {
            var comp = app.project.activeItem;
            if (!(comp instanceof CompItem)) {
                alert("Please select a Composition.");
                return;
            }
            var selectedItem = getDropifySelectedItem();
            if (!selectedItem || !selectedItem.filePath) {
                alert("Please select an item from the list.");
                return;
            }

            var filePath = selectedItem.filePath;
            var fileExtension = filePath.split(".").pop().toLowerCase();

            app.beginUndoGroup("Add Footage or Preset");
            if (fileExtension === "ffx") {
                var selLayers = snapshotLayerArray(comp.selectedLayers);
                if (selLayers.length === 0) {
                    var created = applyDropifyPresetToPlayheadAdjustment(comp, File(filePath), 6);
                    app.endUndoGroup();
                    if (!created) return;
                    return;
                }
                try {
                    var originalTime = comp.time;
                    for (var i = 0; i < selLayers.length; i += 1) {
                        var layer = selLayers[i];
                        var layerStart = layer.inPoint;
                        for (var j = 0; j < selLayers.length; j += 1) {
                            selLayers[j].selected = false;
                        }
                        layer.selected = true;
                        setCompTimeSafe(comp, layerStart);
                        layer.applyPreset(File(filePath));
                    }
                    comp.time = originalTime;
                    for (var r = 0; r < selLayers.length; r += 1) {
                        selLayers[r].selected = true;
                    }
                } catch (ePreset) {
                    alert("Failed to apply preset:\n" + ePreset.toString());
                    app.endUndoGroup();
                    return;
                }
            } else {
                var footageItem = importOrReuseDropifyFootageByPath(filePath);
                if (!footageItem) {
                    alert("File format cannot be imported.");
                    app.endUndoGroup();
                    return;
                }

                var currentTime = comp.time;
                var selectedLayers = comp.selectedLayers;
                var newLayer = comp.layers.add(footageItem);
                newLayer.startTime = currentTime;
                if (selectedLayers.length === 1) {
                    newLayer.moveBefore(selectedLayers[0]);
                } else {
                    newLayer.moveToBeginning();
                }
            }
            app.endUndoGroup();
        }

        listBox.onDoubleClick = activateSelectedItem;

        playBtn.onClick = function () {
            var selectedItem = getDropifySelectedItem();
            if (!selectedItem || !selectedItem.filePath) {
                alert("Select a media item to play.");
                return;
            }

            var ext = getFileExtensionLower(selectedItem.filePath);
            if (ext === "ffx") {
                alert("Play is available for media files only.");
                return;
            }

            try {
                var mediaFile = new File(selectedItem.filePath);
                if (!mediaFile.exists) {
                    alert("Selected media file does not exist.");
                    return;
                }
                mediaFile.execute();
            } catch (ePlay) {
                alert("Could not play media:\n" + ePlay.toString());
            }
        };

        btnRename.onClick = function () {
            var renameSel = toArraySelection(dropifySelectionProxy.selection);
            if (renameSel.length !== 1) {
                alert("Please select exactly one item to rename.");
                return;
            }
            if (isSearchView) {
                alert("Rename works on Saved list only. Click Saved first.");
                return;
            }
            var selectedIndex = renameSel[0].index;
            var roomList = getCurrentRoomList();
            if (selectedIndex < 0 || selectedIndex >= roomList.length) return;
            var newName = prompt("Enter new name:", roomList[selectedIndex].name);
            if (newName !== null && newName !== "") {
                roomList[selectedIndex].name = newName;
                renderSavedList();
                saveCurrentRoomList();
            }
        };

        btnDelete.onClick = function () {
            var deleteSel = toArraySelection(dropifySelectionProxy.selection);
            if (deleteSel.length === 0) {
                alert("Please select one or more items to delete.");
                return;
            }
            if (isSearchView) {
                alert("Delete works on Saved list only. Click Saved first.");
                return;
            }
            if (!confirm("Are you sure?")) return;

            var selectedIndices = [];
            for (var i = 0; i < deleteSel.length; i += 1) {
                selectedIndices.push(deleteSel[i].index);
            }
            selectedIndices.sort(function (a, b) { return b - a; });
            var roomList = getCurrentRoomList();
            for (var k = 0; k < selectedIndices.length; k += 1) {
                if (selectedIndices[k] >= 0 && selectedIndices[k] < roomList.length) {
                    roomList.splice(selectedIndices[k], 1);
                }
            }
            renderSavedList();
            saveCurrentRoomList();
        };

        loadSavedRooms();
        loadSearchFolders();
        updateRoomUi();
        renderSavedList();

        w.onClose = function () {
            dropifyList = null;
            dropifyWindowRef = null;
            dropifySearchEditRef = null;
        };

        try { w.center(); } catch (eCenter) {}
        dropifyWindowRef = w;
        w.show();
    }

    function openFastPasteWindow() {
        if (fastPasteWindowRef && fastPasteWindowRef instanceof Window) {
            try {
                fastPasteWindowRef.show();
                fastPasteWindowRef.active = true;
                fastPasteWindowRef.layout.layout(true);
                return;
            } catch (eReuse) {
                fastPasteWindowRef = null;
            }
        }

        var scriptName = "FAST PASTE v4.0";
        var win = new Window("palette", scriptName, undefined, { resizeable: true });

        win.orientation = "column";
        win.alignChildren = ["center", "top"];
        win.spacing = 8;
        win.margins = 12;

        try { win.graphics.backgroundColor = win.graphics.newBrush(win.graphics.BrushType.SOLID_COLOR, [0.13, 0.13, 0.13]); } catch (eBg) {}

        var title = win.add("statictext", undefined, "FAST PASTE");
        title.graphics.font = ScriptUI.newFont("Arial", 22);
        try { title.graphics.foregroundColor = win.graphics.newPen(win.graphics.PenType.SOLID_COLOR, [0, 1, 0.4], 1); } catch (eTitle) {}

        var creditText = win.add("statictext", undefined, "Made by Bipin ❤️");
        creditText.justify = "center";
        creditText.graphics.font = ScriptUI.newFont("Arial", 9);
        try { creditText.graphics.foregroundColor = win.graphics.newPen(win.graphics.PenType.SOLID_COLOR, [0.6, 0.6, 0.6], 1); } catch (eCredit) {}

        var loadBtn = win.add("button", [0, 0, 250, 35], "1. LOAD FROM CLIPBOARD");

        var previewPanel = win.add("panel", undefined, "Live Crop Preview");
        previewPanel.preferredSize = [250, 140];
        previewPanel.alignChildren = ["center", "center"];

        var imgPreview = previewPanel.add("group");
        imgPreview.preferredSize = [230, 110];

        var statusText = win.add("statictext", undefined, "[ - ] No image loaded");
        statusText.characters = 35;
        statusText.justify = "center";
        statusText.graphics.font = ScriptUI.newFont("Arial", 11);

        var infoText = win.add("statictext", undefined, "Output Size: N/A");
        infoText.characters = 30;
        infoText.justify = "center";
        try { infoText.graphics.foregroundColor = win.graphics.newPen(win.graphics.PenType.SOLID_COLOR, [0.6, 0.6, 0.6], 1); } catch (eInfo) {}

        win.add("panel", [0, 0, 250, 2]);

        var cropTitle = win.add("statictext", undefined, "Step 1: Crop & Frame");
        cropTitle.graphics.font = ScriptUI.newFont("Arial", 12);
        try { cropTitle.graphics.foregroundColor = win.graphics.newPen(win.graphics.PenType.SOLID_COLOR, [0.5, 0.8, 1], 1); } catch (eCropTitle) {}

        var rowCrop = win.add("group");
        rowCrop.spacing = 10;
        rowCrop.add("statictext", undefined, "Ratio:");
        var ratioDropdown = rowCrop.add("dropdownlist", undefined, ["Original", "1:1 Square", "4:5 Portrait", "5:4", "16:9 Landscape", "9:16 Vertical", "3:2", "2:3", "9:10"]);
        ratioDropdown.selection = 0;

        rowCrop.add("statictext", undefined, "Feather:");
        var featherSlider = rowCrop.add("slider", [0, 0, 45, 15], 0, 0, 250);

        var rowPan = win.add("group");
        rowPan.spacing = 10;
        rowPan.add("statictext", undefined, "Pan X:");
        var sliderX = rowPan.add("slider", [0, 0, 60, 15], 50, 0, 100);
        rowPan.add("statictext", undefined, "Pan Y:");
        var sliderY = rowPan.add("slider", [0, 0, 60, 15], 50, 0, 100);

        win.add("panel", [0, 0, 250, 2]);

        var sizeTitle = win.add("statictext", undefined, "Step 2: Timeline Options");
        sizeTitle.graphics.font = ScriptUI.newFont("Arial", 12);
        try { sizeTitle.graphics.foregroundColor = win.graphics.newPen(win.graphics.PenType.SOLID_COLOR, [0.5, 0.8, 1], 1); } catch (eSizeTitle) {}

        var rowMain = win.add("group");
        rowMain.spacing = 15;
        rowMain.add("statictext", undefined, "Use Add To Comp button to place in timeline");

        var rowExtras = win.add("group");
        rowExtras.spacing = 15;
        rowExtras.add("statictext", undefined, "Name:");
        var nameInput = rowExtras.add("edittext", undefined, "Paste");
        nameInput.characters = 7;
        var numberingCheck = rowExtras.add("checkbox", undefined, "Numbering");
        var precompCheck = rowExtras.add("checkbox", undefined, "Pre-compose");

        var rowSize = win.add("group");
        rowSize.spacing = 15;
        rowSize.add("statictext", undefined, "Scale%:");
        var scaleInput = rowSize.add("edittext", undefined, "100");
        scaleInput.characters = 4;
        var fitCompCheck = rowSize.add("checkbox", undefined, "Auto-Fit to Comp");

        var bottomBtnGroup = win.add("group");
        bottomBtnGroup.spacing = 10;
        var clearBtn = bottomBtnGroup.add("button", [0, 0, 80, 40], "CLEAR");
        var importBtn = bottomBtnGroup.add("button", [0, 0, 160, 40], "2. IMPORT (BIN ONLY)");
        var addCompBtn = bottomBtnGroup.add("button", [0, 0, 160, 40], "3. ADD TO COMP");

        sliderX.enabled = false;
        sliderY.enabled = false;
        featherSlider.enabled = false;
        clearBtn.enabled = false;
        importBtn.enabled = false;
        addCompBtn.enabled = false;

        try { importBtn.graphics.backgroundColor = win.graphics.newBrush(win.graphics.BrushType.SOLID_COLOR, [0, 0.6, 1]); } catch (eImportBg) {}
        try { importBtn.graphics.foregroundColor = win.graphics.newPen(win.graphics.PenType.SOLID_COLOR, [1, 1, 1], 1); } catch (eImportFg) {}

        var currentTempFile = null;
        var originalWidth = 0;
        var originalHeight = 0;
        var previewImage = null;
        var lastPreviewRedrawMs = 0;

        function getRatioValueFromLabel(cropLabel) {
            switch (cropLabel) {
                case "1:1 Square": return 1;
                case "4:5 Portrait": return 4 / 5;
                case "5:4": return 5 / 4;
                case "16:9 Landscape": return 16 / 9;
                case "9:16 Vertical": return 9 / 16;
                case "3:2": return 3 / 2;
                case "2:3": return 2 / 3;
                case "9:10": return 9 / 10;
                default: return null;
            }
        }

        function computeCropRect(srcW, srcH, ratioValue, panX, panY) {
            if (!(ratioValue > 0) || !(srcW > 0) || !(srcH > 0)) return null;

            var srcRatio = srcW / srcH;
            var rect = { left: 0, top: 0, width: srcW, height: srcH };

            if (srcRatio > ratioValue) {
                rect.width = Math.max(1, Math.round(srcH * ratioValue));
                rect.height = srcH;
                rect.left = Math.round((srcW - rect.width) * panX);
                rect.top = 0;
            } else {
                rect.height = Math.max(1, Math.round(srcW / ratioValue));
                rect.width = srcW;
                rect.top = Math.round((srcH - rect.height) * panY);
                rect.left = 0;
            }

            if (rect.left < 0) rect.left = 0;
            if (rect.top < 0) rect.top = 0;
            if (rect.left + rect.width > srcW) rect.left = Math.max(0, srcW - rect.width);
            if (rect.top + rect.height > srcH) rect.top = Math.max(0, srcH - rect.height);

            return rect;
        }

        function escapePsString(s) {
            return String(s).replace(/'/g, "''");
        }

        function cropImageFileToPng(srcFile, dstFile, cropRect) {
            try {
                if (!srcFile || !srcFile.exists || !dstFile || !cropRect) return false;

                var stamp = new Date().getTime();
                var psScriptFile = new File(Folder.temp.fsName + "/fp_crop_" + stamp + ".ps1");
                psScriptFile.open("w");

                var psCode = "Add-Type -AssemblyName System.Drawing\n";
                psCode += "$srcPath = '" + escapePsString(srcFile.fsName) + "'\n";
                psCode += "$dstPath = '" + escapePsString(dstFile.fsName) + "'\n";
                psCode += "if (!(Test-Path -LiteralPath $srcPath)) { exit 2 }\n";
                psCode += "$img = $null\n";
                psCode += "$bmp = $null\n";
                psCode += "$g = $null\n";
                psCode += "try {\n";
                psCode += "  $img = [System.Drawing.Image]::FromFile($srcPath)\n";
                psCode += "  $rect = New-Object System.Drawing.Rectangle(" + cropRect.left + ", " + cropRect.top + ", " + cropRect.width + ", " + cropRect.height + ")\n";
                psCode += "  $bmp = New-Object System.Drawing.Bitmap($rect.Width, $rect.Height)\n";
                psCode += "  $g = [System.Drawing.Graphics]::FromImage($bmp)\n";
                psCode += "  $g.DrawImage($img, (New-Object System.Drawing.Rectangle(0, 0, $rect.Width, $rect.Height)), $rect, [System.Drawing.GraphicsUnit]::Pixel)\n";
                psCode += "  $bmp.Save($dstPath, [System.Drawing.Imaging.ImageFormat]::Png)\n";
                psCode += "  exit 0\n";
                psCode += "} catch { exit 1 } finally {\n";
                psCode += "  if ($g -ne $null) { $g.Dispose() }\n";
                psCode += "  if ($bmp -ne $null) { $bmp.Dispose() }\n";
                psCode += "  if ($img -ne $null) { $img.Dispose() }\n";
                psCode += "}\n";

                psScriptFile.write(psCode);
                psScriptFile.close();

                var vbsScriptFile = new File(Folder.temp.fsName + "/fp_crop_" + stamp + ".vbs");
                vbsScriptFile.open("w");
                var vbsCode = 'Set objShell = CreateObject("WScript.Shell")\r\n';
                vbsCode += 'objShell.Run "powershell.exe -ExecutionPolicy Bypass -WindowStyle Hidden -File ""' + psScriptFile.fsName + '""", 0, True\r\n';
                vbsScriptFile.write(vbsCode);
                vbsScriptFile.close();

                system.callSystem('wscript.exe "' + vbsScriptFile.fsName + '"');

                try { psScriptFile.remove(); } catch (ePsRm) {}
                try { vbsScriptFile.remove(); } catch (eVbsRm) {}

                return dstFile.exists;
            } catch (eCrop) {
                return false;
            }
        }

        function chooseCompositionDialog(projRef) {
            var comps = [];
            for (var ci = 1; ci <= projRef.numItems; ci++) {
                if (projRef.item(ci) instanceof CompItem) comps.push(projRef.item(ci));
            }
            if (comps.length === 0) return null;

            var dlg = new Window("dialog", "Choose Composition");
            dlg.orientation = "column";
            dlg.alignChildren = ["fill", "top"];
            dlg.spacing = 8;
            dlg.margins = 12;

            dlg.add("statictext", undefined, "Select composition for this image:");
            var dd = dlg.add("dropdownlist", undefined, []);
            for (var di = 0; di < comps.length; di++) dd.add("item", comps[di].name);
            dd.selection = 0;

            var btns = dlg.add("group");
            btns.alignment = ["right", "center"];
            var okBtn = btns.add("button", undefined, "OK", { name: "ok" });
            btns.add("button", undefined, "Cancel", { name: "cancel" });

            okBtn.active = true;
            if (dlg.show() !== 1 || !dd.selection) return null;
            return comps[dd.selection.index];
        }

        function escapeRegexText(text) {
            return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        }

        function getNextNumberForBaseName(folderItem, baseName) {
            var maxN = 0;
            var re = new RegExp("^" + escapeRegexText(baseName) + "(\\d+)(?:\\..+)?$", "i");

            if (!folderItem) return 1;

            try {
                var count = folderItem.numItems || 0;
                for (var fi = 1; fi <= count; fi++) {
                    var it = folderItem.item(fi);
                    if (!it || !it.name) continue;
                    var m = re.exec(it.name);
                    if (!m || m.length < 2) continue;
                    var n = parseInt(m[1], 10);
                    if (!isNaN(n) && n > maxN) maxN = n;
                }
            } catch (eScanFolder) {}

            return maxN + 1;
        }

        function forceRedraw(throttleMs) {
            var nowMs = (new Date()).getTime();
            if (throttleMs && (nowMs - lastPreviewRedrawMs) < throttleMs) return;
            lastPreviewRedrawMs = nowMs;

            try {
                imgPreview.notify("onDraw");
                win.update();
                return;
            } catch (eNotify) {}

            imgPreview.visible = false;
            imgPreview.visible = true;
        }

        imgPreview.onDraw = function () {
            try {
                var bgBrush = this.graphics.newBrush(this.graphics.BrushType.SOLID_COLOR, [0.13, 0.13, 0.13]);
                this.graphics.newPath();
                this.graphics.rectPath(0, 0, 230, 110);
                this.graphics.fillPath(bgBrush);
            } catch (eDrawBg) {}

            if (currentTempFile && currentTempFile.exists && originalWidth > 0) {
                try {
                    if (!previewImage) previewImage = ScriptUI.newImage(currentTempFile);
                    var img = previewImage;
                    if (!img) return;
                    var maxW = 230;
                    var maxH = 110;
                    var scaleRatio = Math.min(maxW / originalWidth, maxH / originalHeight);
                    var w = originalWidth * scaleRatio;
                    var h = originalHeight * scaleRatio;
                    var x = (maxW - w) / 2;
                    var y = (maxH - h) / 2;

                    this.graphics.drawImage(img, x, y, w, h);

                    var cropLabel = ratioDropdown.selection.text;
                    if (cropLabel !== "Original") {
                        var ratioValue = getRatioValueFromLabel(cropLabel);

                        var srcRatio = w / h;
                        var target = ratioValue;
                        var cropW = w;
                        var cropH = h;
                        var left = 0;
                        var top = 0;
                        var px = sliderX.value / 100;
                        var py = sliderY.value / 100;

                        if (srcRatio > target) {
                            cropW = h * target;
                            left = (w - cropW) * px;
                        } else {
                            cropH = w / target;
                            top = (h - cropH) * py;
                        }

                        var shadow = this.graphics.newBrush(this.graphics.BrushType.SOLID_COLOR, [0, 0, 0, 0.65]);
                        this.graphics.newPath();
                        this.graphics.rectPath(x, y, w, top);
                        this.graphics.rectPath(x, y + top + cropH, w, h - (top + cropH));
                        this.graphics.rectPath(x, y + top, left, cropH);
                        this.graphics.rectPath(x + left + cropW, y + top, w - (left + cropW), cropH);
                        this.graphics.fillPath(shadow);

                        var pen = this.graphics.newPen(this.graphics.PenType.SOLID_COLOR, [0, 1, 0.4], 2);
                        this.graphics.newPath();
                        this.graphics.rectPath(x + left, y + top, cropW, cropH);
                        this.graphics.strokePath(pen);
                    }
                } catch (eDrawImg) {}
            }
        };

        function padZero(num) { return (num < 10) ? "0" + num : num.toString(); }

        function updatePreviewInfo() {
            if (originalWidth === 0 || originalHeight === 0) return;
            var scale = parseFloat(scaleInput.text) || 100;
            var cropLabel = ratioDropdown.selection.text;

            var displayW = originalWidth;
            var displayH = originalHeight;

            if (cropLabel === "Original") {
                sliderX.enabled = false;
                sliderY.enabled = false;
                featherSlider.enabled = false;
            } else {
                sliderX.enabled = true;
                sliderY.enabled = true;
                featherSlider.enabled = true;
                var ratioValue = getRatioValueFromLabel(cropLabel);
                var srcRatio = originalWidth / originalHeight;
                if (srcRatio > ratioValue) {
                    displayW = Math.round(originalHeight * ratioValue);
                } else {
                    displayH = Math.round(originalWidth / ratioValue);
                }
            }

            fitCompCheck.enabled = true;
            precompCheck.enabled = true;
            if (fitCompCheck.value) {
                scaleInput.enabled = false;
                infoText.text = "Output: [Auto-Fit to Comp]";
            } else {
                scaleInput.enabled = true;
                var finalW = Math.round(displayW * (scale / 100));
                var finalH = Math.round(displayH * (scale / 100));
                infoText.text = "Output Size: " + finalW + " x " + finalH + " px";
            }
            forceRedraw();
        }

        ratioDropdown.onChange = updatePreviewInfo;
        scaleInput.onChanging = updatePreviewInfo;
        fitCompCheck.onClick = updatePreviewInfo;
        sliderX.onChanging = function () { forceRedraw(16); };
        sliderY.onChanging = function () { forceRedraw(16); };
        sliderX.onChange = function () { forceRedraw(); };
        sliderY.onChange = function () { forceRedraw(); };

        loadBtn.onClick = function () {
            try {
                var timestamp = new Date().getTime();
                var tempFile = new File(Folder.temp.fsName + "/FastPaste_" + timestamp + ".png");

                var psScriptFile = new File(Folder.temp.fsName + "/grab_clip.ps1");
                psScriptFile.open("w");
                var psCode = "Add-Type -AssemblyName System.Windows.Forms\n";
                psCode += "Add-Type -AssemblyName System.Drawing\n";
                psCode += "$path = '" + tempFile.fsName + "'\n";
                psCode += "try {\n";
                psCode += "  if ([Windows.Forms.Clipboard]::ContainsImage()) {\n";
                psCode += "    $img = [Windows.Forms.Clipboard]::GetImage()\n";
                psCode += "    $img.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)\n";
                psCode += "    exit 0\n";
                psCode += "  } elseif ([Windows.Forms.Clipboard]::ContainsFileDropList()) {\n";
                psCode += "    $files = [Windows.Forms.Clipboard]::GetFileDropList()\n";
                psCode += "    Copy-Item -Path $files[0] -Destination $path -Force\n";
                psCode += "    exit 0\n";
                psCode += "  } else { exit 1 }\n";
                psCode += "} catch { exit 1 }\n";
                psScriptFile.write(psCode);
                psScriptFile.close();

                var vbsScriptFile = new File(Folder.temp.fsName + "/run_clip.vbs");
                vbsScriptFile.open("w");
                var vbsCode = 'Set objShell = CreateObject("WScript.Shell")\r\n';
                vbsCode += 'objShell.Run "powershell.exe -ExecutionPolicy Bypass -WindowStyle Hidden -File ""' + psScriptFile.fsName + '""", 0, True\r\n';
                vbsScriptFile.write(vbsCode);
                vbsScriptFile.close();

                system.callSystem('wscript.exe "' + vbsScriptFile.fsName + '"');
                $.sleep(100);

                if (tempFile.exists) {
                    currentTempFile = tempFile;
                    previewImage = ScriptUI.newImage(tempFile);
                    if (previewImage && previewImage.size) {
                        originalWidth = previewImage.size[0];
                        originalHeight = previewImage.size[1];
                    } else {
                        throw new Error("Could not read clipboard image dimensions.");
                    }

                    sliderX.value = 50;
                    sliderY.value = 50;
                    featherSlider.value = 0;

                    statusText.text = "[OK] Loaded! (" + originalWidth + " x " + originalHeight + " px)";
                    updatePreviewInfo();

                    importBtn.enabled = true;
                    addCompBtn.enabled = true;
                    clearBtn.enabled = true;

                    win.layout.layout(true);
                } else {
                    alert("Clipboard is empty or format not supported!");
                }
            } catch (err) {
                alert("Load Error:\n" + err.toString());
            }
        };

        clearBtn.onClick = function () {
            currentTempFile = null;
            originalWidth = 0;
            originalHeight = 0;
            previewImage = null;

            statusText.text = "[ - ] No image loaded";
            infoText.text = "Output Size: N/A";

            sliderX.value = 50;
            sliderY.value = 50;
            featherSlider.value = 0;

            sliderX.enabled = false;
            sliderY.enabled = false;
            featherSlider.enabled = false;
            fitCompCheck.value = false;
            scaleInput.enabled = true;

            importBtn.enabled = false;
            addCompBtn.enabled = false;
            clearBtn.enabled = false;

            forceRedraw();
        };

        function runFastPasteImport(placeInComp) {
            try {
                if (!currentTempFile || !currentTempFile.exists) return;

                app.beginUndoGroup("Fast Paste Image");
                var proj = app.project;
                if (!proj) {
                    alert("Open a project first!");
                    app.endUndoGroup();
                    return;
                }

                var targetComp = null;
                if (placeInComp) {
                    targetComp = proj.activeItem;
                    if (!targetComp || !(targetComp instanceof CompItem)) {
                        targetComp = chooseCompositionDialog(proj);
                        if (!targetComp) {
                            app.endUndoGroup();
                            return;
                        }
                    }
                }

                var pasteFolder = null;
                var targetFolderName = "FastPaste Images";

                for (var i = 1; i <= proj.numItems; i++) {
                    if (proj.item(i) instanceof FolderItem && proj.item(i).name.toLowerCase() === targetFolderName.toLowerCase()) {
                        pasteFolder = proj.item(i);
                        break;
                    }
                }
                if (!pasteFolder) pasteFolder = proj.items.addFolder(targetFolderName);

                var now = new Date();
                var ts = now.getFullYear() + padZero(now.getMonth() + 1) + padZero(now.getDate()) + "_" + padZero(now.getHours()) + padZero(now.getMinutes());

                var baseName = nameInput.text.replace(/[^a-zA-Z0-9_\-\s]/g, "");
                baseName = baseName.replace(/^\s+|\s+$/g, "");
                if (baseName === "") baseName = "Paste";

                var safeName = baseName;
                var sequenceNumber = 0;
                if (numberingCheck.value) {
                    sequenceNumber = getNextNumberForBaseName(pasteFolder, baseName);
                    safeName = baseName + sequenceNumber;
                }

                var projectPath = proj.file ? proj.file.path : Folder.temp.fsName;
                var finalFolderPath = new Folder(projectPath + "/" + targetFolderName);
                if (!finalFolderPath.exists) finalFolderPath.create();

                var fileStem = safeName.replace(/\s/g, "_");
                if (!numberingCheck.value) {
                    fileStem = fileStem + "_" + ts;
                }

                var finalFile = new File(finalFolderPath.fsName + "/" + fileStem + ".png");

                if (numberingCheck.value) {
                    while (finalFile.exists) {
                        sequenceNumber++;
                        safeName = baseName + sequenceNumber;
                        fileStem = safeName.replace(/\s/g, "_");
                        finalFile = new File(finalFolderPath.fsName + "/" + fileStem + ".png");
                    }
                }

                var cropRect = null;
                var cropLabel = ratioDropdown.selection.text;
                if (cropLabel !== "Original") {
                    var ratioValueForFile = getRatioValueFromLabel(cropLabel);
                    cropRect = computeCropRect(originalWidth, originalHeight, ratioValueForFile, sliderX.value / 100, sliderY.value / 100);
                }

                var fileReady = false;
                if (cropRect) {
                    fileReady = cropImageFileToPng(currentTempFile, finalFile, cropRect);
                    if (!fileReady) {
                        fileReady = currentTempFile.copy(finalFile);
                        alert("Crop export failed, imported original image instead.");
                    }
                } else {
                    fileReady = currentTempFile.copy(finalFile);
                }
                if (!fileReady || !finalFile.exists) throw new Error("Failed to create output image file.");

                var io = new ImportOptions(finalFile);
                var imported = proj.importFile(io);
                if (!imported) throw new Error("AE failed to process the image file.");

                imported.parentFolder = pasteFolder;
                imported.name = safeName + ".png";

                if (!placeInComp) {
                    clearBtn.onClick();
                    statusText.text = "[OK] Saved to Bin Folder!";
                    app.endUndoGroup();
                    return;
                }

                if (targetComp) {
                    var layer = targetComp.layers.add(imported);
                    if (!layer) throw new Error("Failed to place layer in timeline.");
                    layer.name = safeName;

                    var boundsW = imported.width;
                    var boundsH = imported.height;

                    var fv = Math.round(featherSlider.value);
                    if (fv > 0) {
                        var maskGroup = layer.property("ADBE Mask Parade") || layer.property("Masks");
                        if (maskGroup) {
                            var mask = maskGroup.addProperty("ADBE Mask Atom");
                            var m = new Shape();
                            m.vertices = [[0, 0], [boundsW, 0], [boundsW, boundsH], [0, boundsH]];
                            m.closed = true;

                            var maskShape = mask.property("ADBE Mask Shape");
                            if (maskShape) maskShape.setValue(m);

                            var maskMode = mask.property("ADBE Mask Mode");
                            if (maskMode) maskMode.setValue(1);

                            var maskFeather = mask.property("ADBE Mask Feather");
                            if (maskFeather) maskFeather.setValue([fv, fv]);
                        }
                    }

                    if (fitCompCheck.value) {
                        var scaleRatio = Math.min(targetComp.width / boundsW, targetComp.height / boundsH) * 100;
                        layer.transform.scale.setValue([scaleRatio, scaleRatio]);
                    } else {
                        var scalePercent = parseFloat(scaleInput.text) || 100;
                        if (scalePercent !== 100) layer.transform.scale.setValue([scalePercent, scalePercent]);
                    }

                    layer.transform.position.setValue([targetComp.width / 2, targetComp.height / 2]);
                    layer.selected = true;

                    if (precompCheck.value) {
                        targetComp.layers.precompose([layer.index], safeName + " Comp", true);
                    }

                    try { proj.activeItem = targetComp; } catch (eSetActiveComp) {}
                    try { targetComp.openInViewer(); } catch (eOpenComp) {}

                    try { app.executeCommand(app.findMenuCommandId("Selection Tool")); } catch (eTool) {}
                }

                clearBtn.onClick();
                statusText.text = "[OK] Saved & Imported";

                app.endUndoGroup();
            } catch (err) {
                alert("Import Error:\n" + err.toString());
                app.endUndoGroup();
            }
        }

        importBtn.onClick = function () {
            runFastPasteImport(false);
        };

        addCompBtn.onClick = function () {
            runFastPasteImport(true);
        };

        win.onClose = function () {
            fastPasteWindowRef = null;
        };

        try { win.center(); } catch (eCenter) {}
        fastPasteWindowRef = win;
        win.show();
    }

    function showSettingsDialog(settings) {
        var dlg = new Window("dialog", "Settings");
        dlg.orientation = "column";
        dlg.alignChildren = ["fill", "top"];
        dlg.spacing = 8;
        dlg.margins = 12;

        var top = dlg.add("group");
        top.orientation = "row";
        top.alignChildren = ["left", "top"];
        top.spacing = 24;

        var twCol = top.add("group");
        twCol.orientation = "column";
        twCol.alignChildren = ["left", "top"];
        twCol.spacing = 6;

        twCol.add("statictext", undefined, "Twixtor Pro Setting");

        var frRow = twCol.add("group");
        frRow.orientation = "row";
        frRow.add("statictext", undefined, "Frame Rate:");
        var frEdit = frRow.add("edittext", undefined, String(settings.twixtor.frameRate));
        frEdit.characters = 8;

        var customCb = twCol.add("checkbox", undefined, "Enable custom keyframe animation");
        customCb.value = settings.twixtor.enableCustomKeyframeAnimation;

        var spRow = twCol.add("group");
        spRow.orientation = "row";
        spRow.add("statictext", undefined, "Speed %:");
        var speedEdit = spRow.add("edittext", undefined, String(settings.twixtor.speedPercent));
        speedEdit.characters = 8;

        var startCb = twCol.add("checkbox", undefined, "Add keyframes at start");
        startCb.value = settings.twixtor.addKeyframesAtStart;
        var endCb = twCol.add("checkbox", undefined, "Add keyframes at end");
        endCb.value = settings.twixtor.addKeyframesAtEnd;

        var keyRow = twCol.add("group");
        keyRow.orientation = "row";
        keyRow.spacing = 10;

        var k14Col = keyRow.add("group");
        k14Col.orientation = "column";
        k14Col.add("statictext", undefined, "Keys 1-4:");
        var k14Edit = k14Col.add("edittext", undefined, String(settings.twixtor.key14));
        k14Edit.characters = 6;

        var k23Col = keyRow.add("group");
        k23Col.orientation = "column";
        k23Col.add("statictext", undefined, "Keys 2-3:");
        var k23Edit = k23Col.add("edittext", undefined, String(settings.twixtor.key23));
        k23Edit.characters = 6;

        var gapCol = keyRow.add("group");
        gapCol.orientation = "column";
        gapCol.add("statictext", undefined, "Frame Gap:");
        var gapEdit = gapCol.add("edittext", undefined, String(settings.twixtor.frameGap));
        gapEdit.characters = 6;

        var playheadTrimPanel = dlg.add("panel", undefined, "Shift + Split Trim");
        playheadTrimPanel.orientation = "row";
        playheadTrimPanel.alignChildren = ["left", "center"];
        playheadTrimPanel.margins = 10;
        playheadTrimPanel.add("statictext", undefined, "Frames on each side of playhead:");
        var playheadTrimEdit = playheadTrimPanel.add(
            "edittext",
            undefined,
            String(settings.playheadTrim.framesEachSide)
        );
        playheadTrimEdit.characters = 6;
        playheadTrimEdit.helpTip = "Shift+click the Split button to trim selected active layers to this many frames before and after the playhead.";

        dlg.add("panel", undefined, undefined, { borderStyle: "sunken" }).preferredSize.height = 2;

        var delCol = dlg.add("group");
        delCol.orientation = "column";
        delCol.alignChildren = ["left", "top"];
        delCol.spacing = 6;
        delCol.add("statictext", undefined, "Delete All Setting:");

        var modeRow = delCol.add("group");
        modeRow.orientation = "row";
        modeRow.add("statictext", undefined, "Delete Mode:");
        var deleteModeDrop = modeRow.add("dropdownlist", undefined, ["Keys Only", "Keys + Reset Values"]);
        deleteModeDrop.selection = (settings.deleteOptions.deleteMode === "Keys + Reset Values") ? 1 : 0;

        var delGrid = delCol.add("group");
        delGrid.orientation = "row";
        delGrid.alignChildren = ["left", "top"];
        delGrid.spacing = 24;

        var delLeft = delGrid.add("group");
        delLeft.orientation = "column";
        delLeft.alignChildren = ["left", "top"];
        delLeft.spacing = 4;

        var delRight = delGrid.add("group");
        delRight.orientation = "column";
        delRight.alignChildren = ["left", "top"];
        delRight.spacing = 4;

        var cbPosition = delLeft.add("checkbox", undefined, "Position"); cbPosition.value = settings.deleteOptions.position;
        var cbScale = delLeft.add("checkbox", undefined, "Scale"); cbScale.value = settings.deleteOptions.scale;
        var cbRotation = delLeft.add("checkbox", undefined, "Rotation"); cbRotation.value = settings.deleteOptions.rotation;
        var cbOpacity = delLeft.add("checkbox", undefined, "Opacity"); cbOpacity.value = settings.deleteOptions.opacity;
        var cbAnchor = delLeft.add("checkbox", undefined, "Anchor Point"); cbAnchor.value = settings.deleteOptions.anchorPoint;
        var cbEffects = delLeft.add("checkbox", undefined, "Effects"); cbEffects.value = settings.deleteOptions.effects;
        var cbExpr = delLeft.add("checkbox", undefined, "Expression"); cbExpr.value = settings.deleteOptions.expression;

        var cbParent = delRight.add("checkbox", undefined, "Parenting"); cbParent.value = settings.deleteOptions.parenting;
        var cbTrackMatte = delRight.add("checkbox", undefined, "Track Matte"); cbTrackMatte.value = settings.deleteOptions.trackMatte;
        var cbTimeRemap = delRight.add("checkbox", undefined, "Time Remap"); cbTimeRemap.value = settings.deleteOptions.timeRemap;
        var cbTrackers = delRight.add("checkbox", undefined, "Motion Trackers"); cbTrackers.value = settings.deleteOptions.motionTrackers;
        var cbTextAnim = delRight.add("checkbox", undefined, "Text Animators"); cbTextAnim.value = settings.deleteOptions.textAnimators;
        var cbTracking = delRight.add("checkbox", undefined, "Tracking Amount"); cbTracking.value = settings.deleteOptions.trackingAmount;

        var bottom = dlg.add("group");
        bottom.orientation = "row";
        bottom.alignment = ["fill", "top"];

        var saveBtn = bottom.add("button", undefined, "Save", { name: "ok" });
        var restoreBtn = bottom.add("button", undefined, "Restore Defaults");
        var cancelBtn = bottom.add("button", undefined, "Cancel", { name: "cancel" });

        restoreBtn.onClick = function () {
            var d = createDefaultSettings();

            frEdit.text = String(d.twixtor.frameRate);
            customCb.value = d.twixtor.enableCustomKeyframeAnimation;
            speedEdit.text = String(d.twixtor.speedPercent);
            startCb.value = d.twixtor.addKeyframesAtStart;
            endCb.value = d.twixtor.addKeyframesAtEnd;
            k14Edit.text = String(d.twixtor.key14);
            k23Edit.text = String(d.twixtor.key23);
            gapEdit.text = String(d.twixtor.frameGap);
            playheadTrimEdit.text = String(d.playheadTrim.framesEachSide);

            cbPosition.value = d.deleteOptions.position;
            cbScale.value = d.deleteOptions.scale;
            cbRotation.value = d.deleteOptions.rotation;
            cbOpacity.value = d.deleteOptions.opacity;
            cbAnchor.value = d.deleteOptions.anchorPoint;
            cbEffects.value = d.deleteOptions.effects;
            cbExpr.value = d.deleteOptions.expression;
            deleteModeDrop.selection = 0;
            cbParent.value = d.deleteOptions.parenting;
            cbTrackMatte.value = d.deleteOptions.trackMatte;
            cbTimeRemap.value = d.deleteOptions.timeRemap;
            cbTrackers.value = d.deleteOptions.motionTrackers;
            cbTextAnim.value = d.deleteOptions.textAnimators;
            cbTracking.value = d.deleteOptions.trackingAmount;
        };

        saveBtn.onClick = function () {
            settings.twixtor.frameRate = parseNumberOrDefault(frEdit.text, settings.twixtor.frameRate);
            settings.twixtor.enableCustomKeyframeAnimation = !!customCb.value;
            settings.twixtor.speedPercent = parseNumberOrDefault(speedEdit.text, settings.twixtor.speedPercent);
            settings.twixtor.addKeyframesAtStart = !!startCb.value;
            settings.twixtor.addKeyframesAtEnd = !!endCb.value;
            settings.twixtor.key14 = parseNumberOrDefault(k14Edit.text, settings.twixtor.key14);
            settings.twixtor.key23 = parseNumberOrDefault(k23Edit.text, settings.twixtor.key23);
            settings.twixtor.frameGap = Math.max(1, Math.round(parseNumberOrDefault(gapEdit.text, settings.twixtor.frameGap)));
            settings.playheadTrim.framesEachSide = Math.max(
                1,
                Math.round(parseNumberOrDefault(
                    playheadTrimEdit.text,
                    settings.playheadTrim.framesEachSide
                ))
            );

            settings.deleteOptions.position = !!cbPosition.value;
            settings.deleteOptions.scale = !!cbScale.value;
            settings.deleteOptions.rotation = !!cbRotation.value;
            settings.deleteOptions.opacity = !!cbOpacity.value;
            settings.deleteOptions.anchorPoint = !!cbAnchor.value;
            settings.deleteOptions.effects = !!cbEffects.value;
            settings.deleteOptions.expression = !!cbExpr.value;
            settings.deleteOptions.deleteMode = deleteModeDrop.selection ? deleteModeDrop.selection.text : settings.deleteOptions.deleteMode;
            settings.deleteOptions.parenting = !!cbParent.value;
            settings.deleteOptions.trackMatte = !!cbTrackMatte.value;
            settings.deleteOptions.timeRemap = !!cbTimeRemap.value;
            settings.deleteOptions.motionTrackers = !!cbTrackers.value;
            settings.deleteOptions.textAnimators = !!cbTextAnim.value;
            settings.deleteOptions.trackingAmount = !!cbTracking.value;

            dlg.close(1);
        };

        if (dlg.show() !== 1) return false;
        return true;
    }

    // ---------------------------------------------------------------------
    // Liquid Glass Maker
    // Creates a lightweight, native-AE liquid/glass stack instead of
    // depending on a compiled third-party plug-in.  The stack is made from
    // shape layers, gradient fills, blur, a soft highlight, and optional
    // Turbulent Displace.  All paths are guarded so AE can still create a
    // useful fallback shape if a property is unavailable in a version.
    // ---------------------------------------------------------------------
    function liquidSetProperty(effectOrGroup, names, value) {
        if (!effectOrGroup) return false;
        var candidates = names instanceof Array ? names : [names];
        for (var i = 0; i < candidates.length; i++) {
            try {
                var prop = effectOrGroup.property(candidates[i]);
                if (prop) {
                    prop.setValue(value);
                    return true;
                }
            } catch (eSetLiquidProperty) {}
        }
        return false;
    }

    function liquidAddEffect(layer, matchName) {
        if (!layer || !matchName) return null;
        try {
            var effects = layer.property("ADBE Effect Parade");
            return effects ? effects.addProperty(matchName) : null;
        } catch (eAddLiquidEffect) {
            return null;
        }
    }

    function liquidColor255(r, g, b) {
        return [
            Math.max(0, Math.min(255, Number(r) || 0)) / 255,
            Math.max(0, Math.min(255, Number(g) || 0)) / 255,
            Math.max(0, Math.min(255, Number(b) || 0)) / 255
        ];
    }

    function liquidReadNumber(edit, fallback, minValue, maxValue) {
        var n = parseFloat(edit && edit.text);
        if (isNaN(n)) n = fallback;
        if (minValue !== undefined) n = Math.max(minValue, n);
        if (maxValue !== undefined) n = Math.min(maxValue, n);
        return n;
    }

    function liquidSetGradient(group, colorA, colorB, opacity) {
        var gradient = null;
        try { gradient = group.addProperty("ADBE Vector Graphic - G-Fill"); } catch (eGradient) {}
        if (gradient) {
            try {
                // AE stores gradient colors as:
                // [stopCount, position, R,G,B,A, position, R,G,B,A].
                gradient.property("ADBE Vector Grad Colors").setValue([
                    2, 0, colorA[0], colorA[1], colorA[2], 1,
                    1, colorB[0], colorB[1], colorB[2], 1
                ]);
                liquidSetProperty(gradient, "ADBE Vector Grad Start Pt", [-1, -1]);
                liquidSetProperty(gradient, "ADBE Vector Grad End Pt", [1, 1]);
                liquidSetProperty(gradient, "ADBE Vector Fill Opacity", opacity);
                return gradient;
            } catch (eGradientValue) {
                try { gradient.remove(); } catch (eRemoveGradient) {}
            }
        }

        // Safe fallback for hosts that reject the gradient-color array.
        var fill = null;
        try { fill = group.addProperty("ADBE Vector Graphic - Fill"); } catch (eFill) {}
        if (fill) {
            liquidSetProperty(fill, "ADBE Vector Fill Color", colorA);
            liquidSetProperty(fill, "ADBE Vector Fill Opacity", opacity);
        }
        return fill;
    }

    function liquidAddRoundedBody(layer, width, height, roundness, colorA, colorB, opacity, borderWidth, borderOpacity) {
        if (!layer) return;
        var contents = null;
        try { contents = layer.property("ADBE Root Vectors Group"); } catch (eContents) {}
        if (!contents) return;

        var rect = null;
        try { rect = contents.addProperty("ADBE Vector Shape - Rect"); } catch (eRect) {}
        if (rect) {
            try { rect.name = "Liquid Rounded Body"; } catch (eRectName) {}
            liquidSetProperty(rect, "ADBE Vector Rect Size", [width, height]);
            liquidSetProperty(rect, "ADBE Vector Rect Roundness", roundness);
        }

        liquidSetGradient(contents, colorA, colorB, opacity);

        if (borderWidth > 0 && borderOpacity > 0) {
            var stroke = null;
            try { stroke = contents.addProperty("ADBE Vector Graphic - Stroke"); } catch (eStroke) {}
            if (stroke) {
                liquidSetProperty(stroke, "ADBE Vector Stroke Color", [1, 1, 1]);
                liquidSetProperty(stroke, "ADBE Vector Stroke Width", borderWidth);
                liquidSetProperty(stroke, "ADBE Vector Stroke Opacity", borderOpacity);
            }
        }
    }

    function liquidAddBlur(layer, blurAmount) {
        if (!layer || blurAmount <= 0) return;
        var blur = liquidAddEffect(layer, "ADBE Gaussian Blur 2");
        if (!blur) {
            try { blur = liquidAddEffect(layer, "ADBE Gaussian Blur"); } catch (eBlurFallback) {}
        }
        if (blur) {
            liquidSetProperty(blur, ["Blurriness", "ADBE Gaussian Blur 2"], blurAmount);
            liquidSetProperty(blur, "Repeat Edge Pixels", true);
        }
    }

    function liquidAddDropShadow(layer) {
        var shadow = liquidAddEffect(layer, "ADBE Drop Shadow");
        if (!shadow) return;
        liquidSetProperty(shadow, ["Opacity", "Shadow Opacity"], 32);
        liquidSetProperty(shadow, ["Softness", "Shadow Softness"], 28);
        liquidSetProperty(shadow, ["Distance", "Shadow Distance"], 10);
        liquidSetProperty(shadow, ["Direction", "Shadow Direction"], 135);
    }

    function liquidAddDistortion(layer, amount, size) {
        var displace = liquidAddEffect(layer, "ADBE Turbulent Displace");
        if (!displace) return false;
        liquidSetProperty(displace, ["Amount", "ADBE Turbulent Displace-0001"], amount);
        liquidSetProperty(displace, ["Size", "ADBE Turbulent Displace-0002"], size);
        liquidSetProperty(displace, ["Complexity", "ADBE Turbulent Displace-0003"], 2);
        return true;
    }

    function liquidPositionLayer(layer, referenceLayer, comp, offsetY) {
        var x = comp.width / 2;
        var y = comp.height / 2;
        if (referenceLayer) {
            applySmartInsert(layer, referenceLayer);
            try {
                var p = referenceLayer.property("ADBE Transform Group").property("ADBE Position").value;
                x = p[0];
                y = p[1];
            } catch (eReferencePosition) {}
        }
        try {
            layer.property("ADBE Transform Group").property("ADBE Position").setValue([x, y + (offsetY || 0)]);
        } catch (eLiquidPosition) {}
    }

    function liquidMarkLayer(layer, kind) {
        try {
            layer.comment = "QuickTools Liquid Glass | " + kind;
            layer.label = 9;
        } catch (eMarkLiquid) {}
    }

    function liquidCreateLayer(comp, referenceLayer, name, width, height, roundness, colorA, colorB,
                               opacity, blurAmount, borderWidth, borderOpacity, offsetY, kind, opts) {
        var layer = null;
        try { layer = comp.layers.addShape(); } catch (eShapeLayer) { return null; }
        layer.name = name;
        liquidPositionLayer(layer, referenceLayer, comp, offsetY);

        if (referenceLayer) {
            try {
                layer.startTime = referenceLayer.startTime;
                layer.inPoint = referenceLayer.inPoint;
                layer.outPoint = referenceLayer.outPoint;
            } catch (eTimingLiquid) {}
        } else {
            try {
                layer.inPoint = comp.displayStartTime;
                layer.outPoint = comp.displayStartTime + comp.duration;
            } catch (eCompTimingLiquid) {}
        }

        liquidAddRoundedBody(layer, width, height, roundness, colorA, colorB,
            opacity, borderWidth, borderOpacity);
        liquidMarkLayer(layer, kind);

        if (blurAmount > 0) liquidAddBlur(layer, blurAmount);
        if (kind === "Base") liquidAddDropShadow(layer);
        if (opts && opts.distortion && kind === "Base") liquidAddDistortion(layer, opts.refraction, opts.softness);

        if (kind === "Highlight") {
            try { layer.blendingMode = BlendingMode.SCREEN; } catch (eBlendHighlight) {}
        }
        if (kind === "Shine") {
            try { layer.blendingMode = BlendingMode.SCREEN; } catch (eBlendShine) {}
        }
        return layer;
    }

    function liquidCreateStack(comp, referenceLayer, opts) {
        var size = referenceLayer ? getLayerPixelSize(referenceLayer, comp) :
            { width: opts.width, height: opts.height };
        var width = Math.max(20, Math.round(size.width || opts.width));
        var height = Math.max(12, Math.round(size.height || opts.height));
        var round = Math.max(0, Math.min(Math.min(width, height) / 2, opts.roundness));
        var colorA = opts.colorA;
        var colorB = opts.colorB;
        var made = [];

        var base = liquidCreateLayer(
            comp, referenceLayer, "Liquid Glass — Base",
            width, height, round, colorA, colorB, opts.opacity,
            0, opts.borderWidth, opts.borderOpacity, 0, "Base", opts
        );
        if (base) made.push(base);

        var highlight = liquidCreateLayer(
            comp, referenceLayer, "Liquid Glass — Highlight",
            width * 0.86, height * 0.64, Math.max(2, round * 0.78),
            [Math.min(1, colorA[0] + 0.25), Math.min(1, colorA[1] + 0.25), Math.min(1, colorA[2] + 0.25)],
            [1, 1, 1], Math.min(55, opts.opacity * 0.30),
            Math.max(2, opts.blur * 0.55), 0, 0, -height * 0.10, "Highlight", opts
        );
        if (highlight) made.push(highlight);

        var shine = liquidCreateLayer(
            comp, referenceLayer, "Liquid Glass — Shine",
            width * 0.62, Math.max(4, height * 0.13), Math.max(2, round * 0.35),
            [1, 1, 1], [1, 1, 1], Math.min(70, opts.opacity * 0.58),
            Math.max(1, opts.blur * 0.35), 0, 0, -height * 0.27, "Shine", opts
        );
        if (shine) made.push(shine);

        return made;
    }

    function liquidIsImageLayer(layer) {
        if (!layer) return false;
        try {
            return !!(layer.source && layer.source.width > 0 && layer.source.height > 0);
        } catch (eImageLayer) {
            return false;
        }
    }

    function liquidAddImageMask(layer, width, height, feather) {
        if (!layer) return false;
        try {
            var maskGroup = layer.property("ADBE Mask Parade") || layer.property("Masks");
            if (!maskGroup) return false;
            var mask = maskGroup.addProperty("ADBE Mask Atom");
            var shape = new Shape();
            shape.vertices = [[0, 0], [width, 0], [width, height], [0, height]];
            shape.closed = true;
            var maskShape = mask.property("ADBE Mask Shape");
            if (maskShape) maskShape.setValue(shape);
            var maskMode = mask.property("ADBE Mask Mode");
            if (maskMode) maskMode.setValue(1);
            var maskFeather = mask.property("ADBE Mask Feather");
            if (maskFeather) maskFeather.setValue([feather, feather]);
            return true;
        } catch (eImageMask) {
            return false;
        }
    }

    function liquidCreateImageGlass(comp, sourceLayer, opts) {
        if (!sourceLayer || !liquidIsImageLayer(sourceLayer)) return [];

        var made = [];
        var imageLayer = null;
        try { imageLayer = sourceLayer.duplicate(); } catch (eDuplicateImage) { imageLayer = null; }
        if (!imageLayer) return made;

        imageLayer.name = "Liquid Glass — Image Refraction";
        liquidMarkLayer(imageLayer, "Image");
        try {
            imageLayer.enabled = true;
            imageLayer.opacity = 100;
            imageLayer.moveBefore(sourceLayer);
        } catch (eImageOrder) {}

        var sourceW = 0;
        var sourceH = 0;
        try {
            sourceW = sourceLayer.source.width;
            sourceH = sourceLayer.source.height;
        } catch (eImageSize) {}
        if (sourceW <= 0 || sourceH <= 0) {
            var fallbackSize = getLayerPixelSize(sourceLayer, comp);
            sourceW = fallbackSize.width;
            sourceH = fallbackSize.height;
        }

        // The image remains the visual source: blur and displacement bend
        // its own colours instead of replacing them with a flat tint.
        liquidAddImageMask(imageLayer, sourceW, sourceH, Math.max(2, opts.blur * 0.35));
        liquidAddBlur(imageLayer, Math.max(1, opts.blur * 0.55));
        if (opts.distortion) liquidAddDistortion(imageLayer, opts.refraction, opts.softness);
        made.push(imageLayer);

        var size = getLayerPixelSize(imageLayer, comp);
        var overlayOpts = {};
        for (var key in opts) overlayOpts[key] = opts[key];
        overlayOpts.opacity = Math.min(32, Math.max(12, opts.opacity * 0.30));

        var base = liquidCreateLayer(
            comp, imageLayer, "Liquid Glass — Image Gradient",
            size.width, size.height, Math.min(opts.roundness, Math.min(size.width, size.height) / 2),
            opts.colorA, opts.colorB, overlayOpts.opacity, 0,
            opts.borderWidth, opts.borderOpacity, 0, "Base", overlayOpts
        );
        if (base) made.push(base);

        var highlight = liquidCreateLayer(
            comp, imageLayer, "Liquid Glass — Image Highlight",
            size.width * 0.86, size.height * 0.64,
            Math.max(2, opts.roundness * 0.78),
            [1, 1, 1], opts.colorB, Math.min(46, opts.opacity * 0.28),
            Math.max(2, opts.blur * 0.55), 0, 0, -size.height * 0.10, "Highlight", opts
        );
        if (highlight) made.push(highlight);

        var shine = liquidCreateLayer(
            comp, imageLayer, "Liquid Glass — Image Shine",
            size.width * 0.62, Math.max(4, size.height * 0.13),
            Math.max(2, opts.roundness * 0.35),
            [1, 1, 1], [1, 1, 1], Math.min(68, opts.opacity * 0.58),
            Math.max(1, opts.blur * 0.35), 0, 0, -size.height * 0.27, "Shine", opts
        );
        if (shine) made.push(shine);

        return made;
    }

    function liquidImportImageLayer(comp, fileObj) {
        if (!comp || !fileObj || !fileObj.exists) return null;
        try {
            var io = new ImportOptions(fileObj);
            if (!io.canImportAs || io.canImportAs(ImportAsType.FOOTAGE)) {
                var footage = app.project.importFile(io);
                var layer = comp.layers.add(footage);
                layer.name = "Liquid Glass Source — " + fileObj.name;
                try {
                    layer.transform.position.setValue([comp.width / 2, comp.height / 2]);
                    layer.inPoint = comp.displayStartTime;
                    layer.outPoint = comp.displayStartTime + comp.duration;
                    layer.enabled = false;
                } catch (eImportedImageTransform) {}
                return layer;
            }
        } catch (eImportLiquidImage) {}
        return null;
    }

    function liquidFindShapeRect(layer) {
        if (!layer) return null;
        var contents = null;
        try { contents = layer.property("ADBE Root Vectors Group"); } catch (eContentsLiquid) {}
        if (!contents) return null;
        for (var i = 1; i <= contents.numProperties; i++) {
            var p = null;
            try { p = contents.property(i); } catch (ePropLiquid) {}
            if (p && p.matchName === "ADBE Vector Shape - Rect") return p;
        }
        return null;
    }

    function liquidFindEffect(layer, matchName) {
        try {
            var effects = layer.property("ADBE Effect Parade");
            if (!effects) return null;
            for (var i = 1; i <= effects.numProperties; i++) {
                var p = effects.property(i);
                if (p && p.matchName === matchName) return p;
            }
        } catch (eFindLiquidEffect) {}
        return null;
    }

    function liquidUpdateLayer(layer, opts) {
        if (!layer || String(layer.comment || "").indexOf("QuickTools Liquid Glass |") !== 0) return false;
        var kind = String(layer.comment).split("|")[1].replace(/^\s+|\s+$/g, "");
        var width = opts.width;
        var height = opts.height;
        var round = opts.roundness;
        if (kind === "Highlight") {
            width *= 0.86;
            height *= 0.64;
            round *= 0.78;
        } else if (kind === "Shine") {
            width *= 0.62;
            height = Math.max(4, height * 0.13);
            round *= 0.35;
        }

        var rect = liquidFindShapeRect(layer);
        if (rect) {
            liquidSetProperty(rect, "ADBE Vector Rect Size", [width, height]);
            liquidSetProperty(rect, "ADBE Vector Rect Roundness", Math.max(2, round));
        }

        var effects = null;
        try { effects = layer.property("ADBE Effect Parade"); } catch (eEffectsLiquid) {}
        if (effects) {
            var blur = liquidFindEffect(layer, "ADBE Gaussian Blur 2") ||
                liquidFindEffect(layer, "ADBE Gaussian Blur");
            if (blur) liquidSetProperty(blur, ["Blurriness", "ADBE Gaussian Blur 2"], kind === "Base" ? 0 : opts.blur);
            var displace = liquidFindEffect(layer, "ADBE Turbulent Displace");
            if (displace) {
                liquidSetProperty(displace, ["Amount", "ADBE Turbulent Displace-0001"], opts.refraction);
                liquidSetProperty(displace, ["Size", "ADBE Turbulent Displace-0002"], opts.softness);
            }
        }
        if (kind === "Base") {
            try {
                layer.property("ADBE Transform Group").property("ADBE Opacity").setValue(opts.opacity);
            } catch (eOpacityLiquid) {}
        }
        return true;
    }

    function openLiquidGlassMaker() {
        var comp = getActiveComp();
        if (!comp) return;

        var selected = comp.selectedLayers && comp.selectedLayers.length > 0 ?
            comp.selectedLayers[0] : null;
        var defaultSize = selected ? getLayerPixelSize(selected, comp) : { width: 400, height: 120 };

        var dlg = new Window("dialog", "Liquid Glass Maker");
        dlg.orientation = "column";
        dlg.alignChildren = ["fill", "top"];
        dlg.spacing = 7;
        dlg.margins = 12;

        var intro = dlg.add("statictext", undefined,
            "Create a native liquid-glass stack with gradient, highlight, and optional distortion.");
        intro.alignment = ["fill", "top"];

        function addFieldRow(label, value, width) {
            var row = dlg.add("group");
            row.orientation = "row";
            row.alignChildren = ["left", "center"];
            row.spacing = 6;
            var lab = row.add("statictext", undefined, label);
            lab.preferredSize = [105, 20];
            var edit = row.add("edittext", undefined, String(value));
            edit.preferredSize = [width || 72, 22];
            return edit;
        }

        var styleRow = dlg.add("group");
        styleRow.orientation = "row";
        styleRow.alignChildren = ["left", "center"];
        var styleLabel = styleRow.add("statictext", undefined, "Style");
        styleLabel.preferredSize = [105, 20];
        var styleDd = styleRow.add("dropdownlist", undefined, ["Aurora Purple", "Ocean Glass", "Clear Glass", "Sunset"]);
        styleDd.preferredSize = [150, 22];
        styleDd.selection = 0;

        var widthEdit = addFieldRow("Width", defaultSize.width, 75);
        var heightEdit = addFieldRow("Height", defaultSize.height, 75);
        var roundEdit = addFieldRow("Roundness", Math.min(35, Math.round(Math.min(defaultSize.width, defaultSize.height) * 0.28)), 75);
        var blurEdit = addFieldRow("Highlight Blur", 12, 75);
        var opacityEdit = addFieldRow("Glass Opacity", 88, 75);
        var borderEdit = addFieldRow("Border Width", 2, 75);
        var borderOpacityEdit = addFieldRow("Border Opacity", 42, 75);
        var refractionEdit = addFieldRow("Refraction", 10, 75);
        var softnessEdit = addFieldRow("Softness", 55, 75);

        var distortionCb = dlg.add("checkbox", undefined, "Add liquid distortion / moving highlight");
        distortionCb.value = true;
        var gradientCb = dlg.add("checkbox", undefined, "Use two-colour gradient");
        gradientCb.value = true;

        var imageRow = dlg.add("group");
        imageRow.orientation = "row";
        imageRow.alignChildren = ["left", "center"];
        imageRow.spacing = 6;
        var imageCb = imageRow.add("checkbox", undefined, "Use image colours");
        imageCb.value = false;
        var browseImageBtn = imageRow.add("button", undefined, "Browse Image...");
        browseImageBtn.preferredSize = [105, 22];
        var imageNameText = imageRow.add("statictext", undefined, "Selected image layer or file");
        imageNameText.preferredSize = [170, 20];
        imageNameText.helpTip = "Select an image layer in the comp, or browse for an image file.";
        var imageFile = null;

        browseImageBtn.onClick = function () {
            var chosen = File.openDialog("Choose an image for Liquid Glass");
            if (!chosen) return;
            imageFile = chosen;
            imageCb.value = true;
            imageNameText.text = chosen.name;
        };

        function getStyleColors() {
            var index = styleDd.selection ? styleDd.selection.index : 0;
            if (index === 1) return { a: liquidColor255(24, 140, 220), b: liquidColor255(30, 235, 190) };
            if (index === 2) return { a: liquidColor255(135, 165, 205), b: liquidColor255(245, 250, 255) };
            if (index === 3) return { a: liquidColor255(255, 90, 90), b: liquidColor255(255, 170, 35) };
            return { a: liquidColor255(75, 85, 235), b: liquidColor255(205, 75, 255) };
        }

        function readLiquidOptions() {
            var colors = getStyleColors();
            if (!gradientCb.value) colors.b = colors.a;
            return {
                width: Math.max(20, Math.round(liquidReadNumber(widthEdit, 400, 20, 10000))),
                height: Math.max(12, Math.round(liquidReadNumber(heightEdit, 120, 12, 10000))),
                roundness: Math.max(0, liquidReadNumber(roundEdit, 35, 0, 5000)),
                blur: Math.max(0, liquidReadNumber(blurEdit, 12, 0, 200)),
                opacity: Math.max(1, liquidReadNumber(opacityEdit, 88, 1, 100)),
                borderWidth: Math.max(0, liquidReadNumber(borderEdit, 2, 0, 100)),
                borderOpacity: Math.max(0, liquidReadNumber(borderOpacityEdit, 42, 0, 100)),
                refraction: Math.max(0, liquidReadNumber(refractionEdit, 10, 0, 100)),
                softness: Math.max(1, liquidReadNumber(softnessEdit, 55, 1, 500)),
                distortion: !!distortionCb.value,
                colorA: colors.a,
                colorB: colors.b
            };
        }

        var buttonRow = dlg.add("group");
        buttonRow.orientation = "row";
        buttonRow.alignment = ["fill", "center"];
        buttonRow.spacing = 5;
        var createBtn = buttonRow.add("button", undefined, "Create Liquid");
        var applyBtn = buttonRow.add("button", undefined, "Apply To Selected");
        var updateBtn = buttonRow.add("button", undefined, "Update Liquid");
        var closeBtn = buttonRow.add("button", undefined, "Close", { name: "cancel" });

        function createLiquid(useSelected) {
            var opts = readLiquidOptions();
            var ref = useSelected && comp.selectedLayers && comp.selectedLayers.length > 0 ?
                comp.selectedLayers[0] : null;
            if (useSelected && !ref) {
                alert("Select a layer first.");
                return;
            }
            app.beginUndoGroup(useSelected ? "Apply Liquid Glass" : "Create Liquid Glass");
            try {
                var imageSource = null;
                if (imageCb.value) {
                    if (ref && liquidIsImageLayer(ref)) imageSource = ref;
                    else if (imageFile) imageSource = liquidImportImageLayer(comp, imageFile);
                    if (!imageSource) {
                        alert("Use an image layer in the composition or browse for an image file first.");
                        app.endUndoGroup();
                        return;
                    }
                }

                var made = imageSource ?
                    liquidCreateImageGlass(comp, imageSource, opts) :
                    liquidCreateStack(comp, ref, opts);
                if (!made || made.length === 0) alert("Liquid Glass could not create its shape layers.");
            } catch (eCreateLiquid) {
                alert("Liquid Glass failed: " + eCreateLiquid.toString());
            }
            app.endUndoGroup();
        }

        createBtn.onClick = function () { createLiquid(false); };
        applyBtn.onClick = function () { createLiquid(true); };
        updateBtn.onClick = function () {
            var opts = readLiquidOptions();
            var layers = comp.selectedLayers || [];
            var updated = 0;
            app.beginUndoGroup("Update Liquid Glass");
            try {
                for (var i = 0; i < layers.length; i++) if (liquidUpdateLayer(layers[i], opts)) updated++;
            } catch (eUpdateLiquid) {
                alert("Liquid Glass update failed: " + eUpdateLiquid.toString());
            }
            app.endUndoGroup();
            if (updated === 0) alert("Select one or more generated Liquid Glass layers first.");
        };
        closeBtn.onClick = function () { dlg.close(); };

        try { dlg.center(); } catch (eCenterLiquid) {}
        dlg.show();
    }

    function buildRemapPixelKeepSet(filePath, srcFrameDur) {
        // True pixel-level dead-frame detection via ffmpeg mpdecimate with
        // strict thresholds (only genuinely near-identical frames are
        // dropped; encoder-noise duplicates included). The kept-frame list
        // comes back through framemd5 with -copyts: the pts column of each
        // surviving frame is its original frame index (scaled by tb).
        try {
            var ff = resolveFFmpegExecutable();
            if (!ff) return null;
            var tmpPath = Folder.temp.fsName + '\\bipin_remap_keep_' + (new Date().getTime()) + '.txt';
            try {
                system.callSystem(
                    'cmd.exe /d /s /c ""' + ff + '" -y -copyts -i "' + filePath +
                    '" -vf "mpdecimate=hi=1920:lo=480:frac=0.02:max=15" -f framemd5 "' +
                    tmpPath + '" 2>&1"'
                );
            } catch (eRun) {}
            var mf = new File(tmpPath);
            if (!mf.exists || mf.length < 100) return null;
            var out = "";
            try {
                mf.encoding = 'UTF-8';
                if (mf.open('r')) { out = mf.read(); mf.close(); }
            } catch (eRead) { out = ""; }
            try { mf.remove(); } catch (eRm) {}
            if (!out || out.indexOf(",") < 0) return null;

            var lines = String(out).replace(/\r/g, "\n").split("\n");
            var tbSec = 0;
            var keep = {};
            var keptCount = 0;
            for (var i = 0; i < lines.length; i++) {
                var ln = trimString(lines[i]);
                if (!ln) continue;
                if (ln.indexOf("#tb 0:") === 0) {
                    var tbParts = trimString(ln.substring(6)).split("/");
                    var tbn = parseFloat(tbParts[0]), tbd = parseFloat(tbParts[1]);
                    if (tbn > 0 && tbd > 0) tbSec = tbn / tbd;
                    continue;
                }
                if (ln.charAt(0) === "#") continue;
                var parts = ln.split(",");
                if (parts.length < 6) continue;
                var streamId = trimString(parts[0]);
                if (streamId !== "0") continue;
                var pts = parseInt(trimString(parts[2]), 10);
                if (isNaN(pts)) continue;
                var idx;
                if (srcFrameDur > 0 && tbSec > 0) {
                    idx = Math.round((pts * tbSec) / srcFrameDur);
                } else {
                    idx = pts;
                }
                if (keep[idx] === undefined) { keep[idx] = true; keptCount++; }
            }
            if (keptCount < 2) return null;
            return { keep: keep, total: keptCount, dead: -1 };
        } catch (ePix) {
            return null;
        }
    }

    function addPerFrameTimeRemapToSelectedLayers() {
        var comp = getActiveComp();
        if (!comp) return;

        var layers = snapshotLayerArray(comp.selectedLayers);
        if (!layers || layers.length === 0) {
            alert("Select one or more video or precomposition layers first.");
            return;
        }

        var frameDuration = Math.max(comp.frameDuration, 0.000001);
        var estimatedKeys = 0;
        for (var c = 0; c < layers.length; c++) {
            try {
                estimatedKeys += Math.max(
                    1,
                    Math.ceil(((layers[c].outPoint - layers[c].inPoint) / frameDuration) - 0.000001)
                );
            } catch (eEstimate) {}
        }

        if (estimatedKeys > 2500) {
            if (!confirm(
                "This will analyze approximately " + estimatedKeys +
                " frames per selected layer.\n\nContinue?"
            )) {
                return;
            }
        }

        var converted = 0;
        var totalDead = 0;
        var report = [];
        var skipped = [];
        var pixelCache = {};
        app.beginUndoGroup("Per-Frame Time Remap (clean dead frames)");
        try {
            for (var i = 0; i < layers.length; i++) {
                var layer = layers[i];
                var layerName = "Layer " + (i + 1);
                try { layerName = String(layer.name || layerName); } catch (eLayerName) {}

                try {
                    if (layer.locked) {
                        skipped.push(layerName + " (locked)");
                        continue;
                    }
                } catch (eLocked) {}

                try {
                    if (layer.source && layer.source.mainSource &&
                        layer.source.mainSource.isStill) {
                        skipped.push(layerName + " (still image)");
                        continue;
                    }
                } catch (eStill) {}

                try {
                    if (layer.canSetTimeRemapEnabled === false ||
                        layer.canSetTimeRemap === false) {
                        skipped.push(layerName + " (Time Remap unavailable)");
                        continue;
                    }
                } catch (eCanRemap) {}

                try {
                    layer.timeRemapEnabled = true;
                    var remap = layer.property("ADBE Time Remapping");
                    if (!remap) throw new Error("Time Remap property unavailable.");

                    var startTime = layer.inPoint;
                    var outTime = layer.outPoint;

                    // Source frame duration: identical displayed source frames
                    // (dead frames) are detected by quantizing remap values to
                    // source-frame indices.
                    var srcFrameDur = 0;
                    try {
                        if (layer.source && layer.source.frameDuration > 0) {
                            srcFrameDur = layer.source.frameDuration;
                        }
                    } catch (eSrcFd) {}

                    // True pixel-level dead-frame analysis (framemd5), cached
                    // per source file across layers.
                    var srcFilePath = "";
                    try {
                        if (layer.source && layer.source.file) {
                            srcFilePath = String(layer.source.file.fsName || "");
                        }
                    } catch (eSrcFilePath) {}
                    var pixelSet = null;
                    if (srcFilePath !== "") {
                        if (pixelCache[srcFilePath] === undefined) {
                            pixelCache[srcFilePath] = buildRemapPixelKeepSet(srcFilePath, srcFrameDur);
                        }
                        pixelSet = pixelCache[srcFilePath];
                    }

                    var frameCount = Math.max(
                        1,
                        Math.ceil(((outTime - startTime) / frameDuration) - 0.000001)
                    );
                    var samples = [];

                    // Sample the current playback mapping first. This preserves
                    // trims, stretch, reverse playback, and existing remapping
                    // while touching no other layer properties.
                    for (var f = 0; f < frameCount; f++) {
                        var sampleTime = startTime + (f * frameDuration);
                        if (sampleTime >= outTime - 0.000001) break;
                        samples.push({
                            time: sampleTime,
                            value: remap.valueAtTime(sampleTime, false)
                        });
                    }
                    if (samples.length === 0) {
                        samples.push({
                            time: startTime,
                            value: remap.valueAtTime(startTime, false)
                        });
                    }

                    // Bake an existing Time Remap expression into the sampled
                    // per-frame keys. Effects, transforms, masks, and all other
                    // layer data remain untouched.
                    try {
                        if (remap.expressionEnabled || String(remap.expression || "") !== "") {
                            remap.expressionEnabled = false;
                            remap.expression = "";
                        }
                    } catch (eClearRemapExpression) {}

                    // --- Dead-frame cleanup ---------------------------------
                    // Two detectors, combined:
                    //  a) timing: runs of the same displayed source frame
                    //     (cadence duplicates from stretch/hold/remap),
                    //  b) pixels: decoded frames identical to a neighbour
                    //     (true dead frames inside the file itself).
                    var kept = [];
                    var lastIdx = null;
                    var deadPixels = 0;
                    var deadTiming = 0;
                    for (var s = 0; s < samples.length; s++) {
                        var v = samples[s].value;
                        var idx;
                        if (srcFrameDur > 0) {
                            idx = Math.floor((v / srcFrameDur) + 0.0005);
                        } else {
                            idx = Math.round(v * 100000);
                        }
                        var timingDead = (lastIdx !== null && idx === lastIdx);
                        var pixelDead = !!pixelSet && (srcFrameDur > 0) && (pixelSet.keep[idx] === undefined);
                        if (!timingDead && !pixelDead) {
                            kept.push(samples[s]);
                            lastIdx = idx;
                        } else if (timingDead) {
                            deadTiming++;
                        } else {
                            deadPixels++;
                        }
                    }
                    var dead = samples.length - kept.length;

                    // Even re-spacing: distribute the surviving unique frames
                    // uniformly across the layer span for a smooth, regular flow.
                    var times = [];
                    var values = [];
                    var n = kept.length;
                    for (var k2 = 0; k2 < n; k2++) {
                        times.push(startTime + (((outTime - startTime) * k2) / n));
                        values.push(kept[k2].value);
                    }

                    // Rebuild keys exactly, without ever emptying the property
                    // (After Effects rejects writes on an emptied Time Remap:
                    // "property or a parent property is hidden").
                    // 1) Reduce to a single key - the property never hits zero.
                    var keptKeyTime = null;
                    while (remap.numKeys > 1) {
                        try { remap.removeKey(remap.numKeys); } catch (eTrimKeys) { break; }
                    }
                    if (remap.numKeys === 1) {
                        try { keptKeyTime = remap.keyTime(1); } catch (eKeepTime) {}
                    }

                    // 2) Write the new set: atomic batch first, per-key fallback.
                    var wrote = false;
                    try {
                        if (times.length && remap.setValuesAtTimes) {
                            remap.setValuesAtTimes(times, values);
                            wrote = true;
                        }
                    } catch (eBatchRemap) { wrote = false; }
                    if (!wrote) {
                        for (var s2 = 0; s2 < times.length; s2++) {
                            remap.setValueAtTime(times[s2], values[s2]);
                        }
                    }

                    // 3) Drop the spared key if our first time did not merge
                    //    with it (it normally sits at inPoint and merges).
                    if (keptKeyTime !== null) {
                        var mergedKey = false;
                        for (var q = 0; q < times.length; q++) {
                            if (Math.abs(times[q] - keptKeyTime) < 0.00005) { mergedKey = true; break; }
                        }
                        if (!mergedKey) {
                            for (var rk = remap.numKeys; rk >= 1; rk--) {
                                var kt = 0;
                                try { kt = remap.keyTime(rk); } catch (eKeyTime) { continue; }
                                if (Math.abs(kt - keptKeyTime) < 0.00005) {
                                    try { remap.removeKey(rk); } catch (eRemoveRemapKey) {}
                                    break;
                                }
                            }
                        }
                    }

                    // Hold interpolation: every surviving frame is an
                    // independent, evenly spaced display step.
                    for (var ki = 1; ki <= remap.numKeys; ki++) {
                        try {
                            remap.setInterpolationTypeAtKey(
                                ki,
                                KeyframeInterpolationType.HOLD,
                                KeyframeInterpolationType.HOLD
                            );
                        } catch (eHoldKey) {}
                    }

                    report.push(
                        layerName + ": " + samples.length + " frames, " +
                        dead + " dead removed (" + deadPixels + " pixel-identical, " +
                        deadTiming + " timing), " + remap.numKeys + " even keys" +
                        (pixelSet ? "" : " [pixels unavailable - timing only]")
                    );
                    totalDead += dead;
                    converted++;
                } catch (eLayerRemap) {
                    skipped.push(layerName + " (" + eLayerRemap.toString() + ")");
                }
            }
        } finally {
            app.endUndoGroup();
        }

        if (converted === 0) {
            alert("No selected layer could be converted to per-frame Time Remap.");
        } else {
            var msg = "Per-frame Remap done on " + converted + " layer(s).\n" +
                "Dead frames removed: " + totalDead + ". Survivors evenly re-spaced.\n\n" +
                report.join("\n");
            if (skipped.length > 0) msg += "\n\nSkipped:\n" + skipped.join("\n");
            alert(msg);
        }
    }

    function freezeLayerSegmentAtTime(layer, freezeTime, frameDuration) {
        if (!layer) return false;
        try {
            if (layer.locked) return false;
        } catch (eLockedFreeze) {}

        // Still-image layers are already frozen; splitting them is enough.
        try {
            if (layer.source && layer.source.mainSource && layer.source.mainSource.isStill) {
                return true;
            }
        } catch (eStillFreeze) {}

        try {
            if (layer.canSetTimeRemap === false) {
                try { layer.selected = true; } catch (eSelectNativeFreeze) {}
                var nativeFreezeId = app.findMenuCommandId("Freeze Frame");
                if (nativeFreezeId) {
                    app.executeCommand(nativeFreezeId);
                    return true;
                }
                return false;
            }
        } catch (eCanRemapFreeze) {}

        try {
            layer.timeRemapEnabled = true;
            var remap = layer.property("ADBE Time Remapping");
            if (!remap) throw new Error("Time Remapping was not available.");

            var frozenSourceTime = remap.valueAtTime(freezeTime, false);
            for (var k = remap.numKeys; k >= 1; k--) {
                try { remap.removeKey(k); } catch (eRemoveRemapKey) {}
            }

            var firstTime = layer.inPoint;
            var lastTime = Math.max(firstTime, layer.outPoint - Math.max(frameDuration, 0.001));
            remap.setValueAtTime(firstTime, frozenSourceTime);
            remap.setValueAtTime(lastTime, frozenSourceTime);

            try {
                remap.setInterpolationTypeAtKey(1, KeyframeInterpolationType.HOLD, KeyframeInterpolationType.HOLD);
                if (remap.numKeys >= 2) {
                    remap.setInterpolationTypeAtKey(2, KeyframeInterpolationType.HOLD, KeyframeInterpolationType.HOLD);
                }
            } catch (eHoldRemap) {}
            return true;
        } catch (eFreezeRemap) {
            try {
                layer.selected = true;
                var fallbackFreezeId = app.findMenuCommandId("Freeze Frame");
                if (fallbackFreezeId) {
                    app.executeCommand(fallbackFreezeId);
                    return true;
                }
            } catch (eNativeFreezeFallback) {}
            return false;
        }
    }

    function freezeSelectedLayersAtPlayhead(comp, duplicateBeforeFreeze) {
        if (!comp || !(comp instanceof CompItem)) return { count: 0, segments: [] };
        var selected = snapshotLayerArray(comp.selectedLayers);
        if (selected.length === 0) {
            alert("Select one or more image/video layers first.");
            return { count: 0, segments: [] };
        }

        var t = comp.time;
        var frameDuration = Math.max(comp.frameDuration, 0.001);
        var frozenCount = 0;
        var frozenSegments = [];
        app.beginUndoGroup(duplicateBeforeFreeze ?
            "Duplicate And Freeze At Playhead" :
            "Split And Freeze At Playhead");
        try {
            for (var i = 0; i < selected.length; i++) {
                var layer = selected[i];
                if (!layer || t <= layer.inPoint || t >= layer.outPoint) continue;
                try {
                    if (!layer.source || !layer.source.width || !layer.source.height) continue;
                } catch (eNotFootageFreeze) {
                    continue;
                }

                var rightPart = null;
                if (duplicateBeforeFreeze) {
                    try {
                        rightPart = layer.duplicate();
                        // Preserve the source layer completely. The frozen
                        // duplicate begins at the playhead and covers only
                        // the remaining visible duration.
                        rightPart.inPoint = t;
                        rightPart.outPoint = layer.outPoint;
                    } catch (eDuplicateFreeze) {
                        rightPart = null;
                    }
                } else {
                    try {
                        if (typeof layer.splitLayer === "function") rightPart = layer.splitLayer(t);
                    } catch (eSplitFreeze) {}
                    if (!rightPart) {
                        // Some AE 2024 builds split the layer but return no
                        // object. Find the new right-hand segment explicitly.
                        try {
                            for (var scan = 1; scan <= comp.numLayers; scan++) {
                                var candidate = comp.layer(scan);
                                if (candidate === layer) continue;
                                if (Math.abs(candidate.inPoint - t) < frameDuration * 0.51 &&
                                    candidate.source === layer.source &&
                                    candidate.outPoint > t) {
                                    rightPart = candidate;
                                    break;
                                }
                            }
                        } catch (eFindRightFreeze) {}
                    }
                }
                if (!rightPart) continue;

                if (duplicateBeforeFreeze) {
                    // Native Freeze Frame acts on the current selection. Keep
                    // only the duplicate selected so a fallback command can
                    // never alter the preserved source layer.
                    try {
                        for (var deselectIndex = 1; deselectIndex <= comp.numLayers; deselectIndex++) {
                            comp.layer(deselectIndex).selected = false;
                        }
                    } catch (eDeselectBeforeDuplicateFreeze) {}
                }
                try { rightPart.selected = true; } catch (eSelectRightFreeze) {}
                if (freezeLayerSegmentAtTime(rightPart, t, frameDuration)) {
                    try {
                        rightPart.name = layer.name +
                            (duplicateBeforeFreeze ? " [Frozen Copy @" : " [Frozen @") +
                            t.toFixed(3) + "s]";
                    } catch (eNameFreeze) {}
                    frozenCount++;
                    frozenSegments.push(rightPart);
                } else if (duplicateBeforeFreeze) {
                    // Avoid leaving an unfrozen duplicate behind when the
                    // selected layer cannot be frozen.
                    try { rightPart.remove(); } catch (eRemoveFailedFreezeCopy) {}
                }
            }

            // Leave every successful frozen result selected for immediate
            // adjustment, regardless of which freeze mode was used.
            for (var selectIndex = 0; selectIndex < frozenSegments.length; selectIndex++) {
                try { frozenSegments[selectIndex].selected = true; } catch (eReselectFrozen) {}
            }
        } catch (eFreezeSelected) {
            alert("Freeze Frame failed: " + eFreezeSelected.toString());
        }
        app.endUndoGroup();
        returnFocusToCompViewer(comp);
        return { count: frozenCount, segments: frozenSegments };
    }

    function importStillBetweenFrozenSegments(comp, stillFile, segments, freezeTime) {
        if (!comp || !stillFile || !stillFile.exists || !segments || segments.length === 0) return null;
        try {
            var io = new ImportOptions(stillFile);
            var footage = app.project.importFile(io);
            var stillLayer = comp.layers.add(footage);
            stillLayer.name = "Freeze Frame Still @" + freezeTime.toFixed(3) + "s";
            stillLayer.inPoint = freezeTime;

            var endTime = freezeTime + comp.frameDuration;
            for (var i = 0; i < segments.length; i++) {
                if (segments[i].outPoint > endTime) endTime = segments[i].outPoint;
            }
            stillLayer.outPoint = endTime;
            stillLayer.transform.position.setValue([comp.width / 2, comp.height / 2]);

            // A PNG rendered from the full composition already matches the
            // comp dimensions, so 100% scale preserves the exact frame.
            try { stillLayer.moveBefore(segments[0]); } catch (eMoveStill) {}
            return stillLayer;
        } catch (eImportStill) {
            alert("The still was saved but could not be inserted into the composition:\n" + eImportStill.toString());
            return null;
        }
    }

    function renderCurrentFrameToProjectFolder(comp) {
        if (!comp || !app.project || !app.project.file) {
            alert("Save the After Effects project first so the still can be written beside it.");
            return null;
        }

        var folder = app.project.file.parent;
        var projectBase = app.project.file.displayName.replace(/\.[^\.]+$/, "");
        var frameNumber = Math.round(comp.time / Math.max(comp.frameDuration, 0.001));
        var safeBase = projectBase.replace(/[\\\/:*?"<>|]/g, "_");
        var outputBase = new File(folder.fsName + "/" + safeBase + "_freeze_" + frameNumber + ".png");
        var rq = app.project.renderQueue;
        var rqItem = null;
        var previousStates = [];
        var outputFile = null;

        try {
            for (var i = 1; i <= rq.numItems; i++) {
                var existing = rq.item(i);
                previousStates.push({ item: existing, render: existing.render });
                existing.render = false;
            }

            rqItem = rq.items.add(comp);
            rqItem.render = true;
            rqItem.timeSpanStart = comp.time;
            rqItem.timeSpanDuration = Math.max(comp.frameDuration, 0.001);

            var outputModule = rqItem.outputModule(1);
            outputModule.applyTemplate("PNG Sequence");
            outputModule.file = outputBase;
            rq.render();

            if (outputBase.exists && outputBase.length > 0) {
                outputFile = outputBase;
            } else {
                // Some AE templates append a frame number to the chosen name.
                var files = folder.getFiles();
                for (var f = 0; f < files.length; f++) {
                    if (files[f] instanceof File &&
                        files[f].name.indexOf(safeBase + "_freeze_" + frameNumber) === 0 &&
                        /\.png$/i.test(files[f].name)) {
                        outputFile = files[f];
                        break;
                    }
                }
            }
        } catch (eRenderStill) {
            alert("Could not save the still image:\n" + eRenderStill.toString());
        } finally {
            for (var r = 0; r < previousStates.length; r++) {
                try { previousStates[r].item.render = previousStates[r].render; } catch (eRestoreRQ) {}
            }
            if (rqItem) {
                try { rqItem.remove(); } catch (eRemoveStillRQ) {}
            }
        }

        if (outputFile) return outputFile;
        alert("The still render completed, but the PNG file could not be located.");
        return null;
    }

    function openFreezeFrameWindow() {
        var comp = getActiveComp();
        if (!comp) return;

        var dlg = new Window("dialog", "Freeze Frame");
        dlg.orientation = "column";
        dlg.alignChildren = ["fill", "top"];
        dlg.spacing = 7;
        dlg.margins = 12;

        var info = dlg.add("statictext", undefined,
            "Freeze selected active image/video layers at the current playhead.");
        info.alignment = ["fill", "top"];

        var modePanel = dlg.add("panel", undefined, "Freeze mode");
        modePanel.orientation = "column";
        modePanel.alignChildren = ["left", "top"];
        modePanel.margins = 10;
        modePanel.spacing = 5;

        var duplicateFreezeRb = modePanel.add(
            "radiobutton",
            undefined,
            "Duplicate layer, then freeze the copy (keeps original)"
        );
        var splitFreezeRb = modePanel.add(
            "radiobutton",
            undefined,
            "Split layer and freeze the right segment (original behavior)"
        );
        duplicateFreezeRb.value = true;
        splitFreezeRb.value = false;

        var saveInfo = dlg.add("statictext", undefined,
            "The optional still is rendered beside the saved After Effects project.");
        saveInfo.alignment = ["fill", "top"];

        var savePngCb = dlg.add("checkbox", undefined, "Also save the current composition frame as a PNG");
        savePngCb.value = false;

        var buttons = dlg.add("group");
        buttons.orientation = "row";
        buttons.alignment = ["right", "center"];
        var freezeBtn = buttons.add("button", undefined, "Freeze Selected");
        freezeBtn.preferredSize = [115, 24];
        var freezeSaveBtn = buttons.add("button", undefined, "Freeze + Save PNG");
        freezeSaveBtn.preferredSize = [125, 24];
        var closeBtn = buttons.add("button", undefined, "Close", { name: "cancel" });
        closeBtn.preferredSize = [75, 24];

        function runFreeze(alsoSave) {
            var duplicateMode = !!duplicateFreezeRb.value;
            var freezeResult = freezeSelectedLayersAtPlayhead(comp, duplicateMode);
            if (!freezeResult || freezeResult.count === 0) {
                alert("No active image/video layer could be frozen at the current playhead.");
                return;
            }
            var message = freezeResult.count +
                (duplicateMode ? " duplicated layer(s) frozen" : " layer segment(s) frozen") +
                " at the current playhead.";
            if (alsoSave || savePngCb.value) {
                var still = renderCurrentFrameToProjectFolder(comp);
                if (still) {
                    var stillLayer = importStillBetweenFrozenSegments(
                        comp, still, freezeResult.segments, comp.time
                    );
                    message += "\n\nStill saved beside the project:\n" + still.fsName;
                    if (stillLayer) message += "\nInserted into the composition as a still layer.";
                }
            }
            alert(message);
            dlg.close();
        }

        freezeBtn.onClick = function () { runFreeze(false); };
        freezeSaveBtn.onClick = function () { runFreeze(true); };
        closeBtn.onClick = function () { dlg.close(); };

        try { dlg.center(); } catch (eCenterFreeze) {}
        dlg.show();
    }

    // ---------------------------------------------------------------------
    // Gemini Animation Assistant
    // Gemini returns a small, validated action plan. The JSX applies only
    // supported operations; it never evals or executes Gemini-generated JSX.
    // ---------------------------------------------------------------------
    function qtGeminiJsonEscape(value) {
        return String(value === undefined || value === null ? "" : value)
            .replace(/\\/g, "\\\\")
            .replace(/"/g, "\\\"")
            .replace(/\r/g, "\\r")
            .replace(/\n/g, "\\n")
            .replace(/\t/g, "\\t");
    }

    function qtGeminiReadSetting(key, fallback) {
        try {
            if (app.settings.haveSetting("QuickToolsGemini", key)) {
                return app.settings.getSetting("QuickToolsGemini", key);
            }
        } catch (eGeminiReadSetting) {}
        return fallback;
    }

    function qtGeminiSaveSetting(key, value) {
        try {
            app.settings.saveSetting("QuickToolsGemini", key, String(value || ""));
            return true;
        } catch (eGeminiSaveSetting) {
            return false;
        }
    }

    function qtGeminiValueText(value) {
        if (value instanceof Array) {
            var parts = [];
            for (var i = 0; i < value.length; i++) parts.push(String(value[i]));
            return "[" + parts.join(", ") + "]";
        }
        return String(value);
    }

    function qtGeminiPropertyValue(layer, propertyName) {
        var prop = null;
        try {
            var tr = layer.property("ADBE Transform Group");
            var map = {
                "position": "ADBE Position",
                "scale": "ADBE Scale",
                "rotation": "ADBE Rotate Z",
                "opacity": "ADBE Opacity",
                "anchor point": "ADBE Anchor Point",
                "anchorpoint": "ADBE Anchor Point",
                "x rotation": "ADBE Rotate X",
                "y rotation": "ADBE Rotate Y",
                "z rotation": "ADBE Rotate Z",
                "orientation": "ADBE Orientation"
            };
            var key = String(propertyName || "").toLowerCase();
            if (tr && map[key]) prop = tr.property(map[key]);
        } catch (eGeminiPropertyValue) {}
        if (!prop) {
            try { prop = layer.property(propertyName); } catch (eDirectGeminiProperty) {}
        }
        if (!prop) return null;
        try { return prop.value; } catch (eReadGeminiValue) { return null; }
    }

    function qtGeminiBuildContext(comp) {
        var lines = [];
        lines.push("After Effects composition: " + comp.name);
        lines.push("Width: " + comp.width + ", Height: " + comp.height +
            ", FPS: " + comp.frameRate + ", Duration: " + comp.duration);
        lines.push("Current playhead: " + comp.time);

        var layers = snapshotLayerArray(comp.selectedLayers);
        if (layers.length === 0) {
            lines.push("No layers are selected. Give general advice only; do not invent layer names.");
            return lines.join("\n");
        }

        lines.push("Selected layers:");
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            lines.push("- Layer " + layer.index + ": " + layer.name +
                " | in=" + layer.inPoint + " out=" + layer.outPoint);
            try {
                lines.push("  Position=" + qtGeminiValueText(qtGeminiPropertyValue(layer, "Position")) +
                    " Scale=" + qtGeminiValueText(qtGeminiPropertyValue(layer, "Scale")) +
                    " Rotation=" + qtGeminiValueText(qtGeminiPropertyValue(layer, "Rotation")) +
                    " Opacity=" + qtGeminiValueText(qtGeminiPropertyValue(layer, "Opacity")));
            } catch (eTransformContext) {}
            try {
                lines.push("  Source=" + (layer.source ? layer.source.name : "none"));
            } catch (eSourceContext) {}
            try {
                var effects = layer.property("ADBE Effect Parade");
                var effectNames = [];
                if (effects) {
                    for (var e = 1; e <= effects.numProperties; e++) {
                        var effect = effects.property(e);
                        if (effect) effectNames.push(effect.name);
                    }
                }
                lines.push("  Effects=" + (effectNames.length ? effectNames.join(", ") : "none"));
            } catch (eEffectsContext) {}
        }
        return lines.join("\n");
    }

    function qtGeminiBuildRequest(prompt, context, modelName, mode) {
        var instruction;
        if (String(mode || "code").toLowerCase() === "ask") {
            instruction =
                "You are an After Effects education and editing assistant. " +
                "Answer the user's question clearly in plain text with concise practical steps. " +
                "Do not return JSON, JSX, JavaScript, shell commands, or an action plan. " +
                "This is guidance mode: do not propose automatic layer mutations.";
        } else {
            instruction =
                "You are an After Effects animation assistant. Return JSON only, with no markdown. " +
                "Use this exact shape: {\"summary\":\"short summary\",\"actions\":[...]}. " +
                "Allowed action types are: animate_property, set_keyframes, remove_keyframes, set_property, add_effect, set_expression, set_text, rename_layer. " +
                "For layers use the exact layer name or the string selected. " +
                "Supported transform properties are Position, Scale, Rotation, Opacity, Anchor Point, X Rotation, Y Rotation, Z Rotation, Orientation. " +
                "animate_property requires property, startTime, endTime, startValue, endValue. It may include easing as linear, hold, ease, or a cubic array [x1,y1,x2,y2]. " +
                "set_keyframes requires property and keys as an array of {time,value}; it may include the same easing values. " +
                "remove_keyframes requires property and may include startTime and endTime; otherwise it removes all keys on that property. " +
                "set_property requires property and value and may include time. " +
                "add_effect requires effect and may include a properties object. " +
                "set_expression requires property and expression. " +
                "set_text requires text. " +
                "Do not return JSX, JavaScript, shell commands, file paths, or unsupported operations. " +
                "Times are composition seconds. If the user says from now, from the playhead, or in N seconds, set relativeToPlayhead true and use time offsets. " +
                "Keep numeric values reasonable for the composition.";
        }

        var generationConfig = String(mode || "code").toLowerCase() === "ask" ?
            "{\"temperature\":0.2}" :
            "{\"temperature\":0.2,\"responseMimeType\":\"application/json\"}";
        return "{\"contents\":[{\"role\":\"user\",\"parts\":[{\"text\":\"" +
            qtGeminiJsonEscape(instruction + "\n\nPROJECT CONTEXT:\n" + context +
                "\n\nUSER REQUEST:\n" + prompt) +
            "\"}]}],\"generationConfig\":" + generationConfig + "}";
    }

    function qtGeminiCallApi(apiKey, modelName, prompt, context, mode) {
        var requestFile = null;
        var responseFile = null;
        try {
            var stamp = new Date().getTime();
            requestFile = new File(Folder.temp.fsName + "/QuickTools_Gemini_Request_" + stamp + ".json");
            responseFile = new File(Folder.temp.fsName + "/QuickTools_Gemini_Response_" + stamp + ".txt");
            requestFile.encoding = "UTF-8";
            requestFile.open("w");
            requestFile.write(qtGeminiBuildRequest(prompt, context, modelName, mode));
            requestFile.close();

            var url = "https://generativelanguage.googleapis.com/v1beta/models/" +
                String(modelName || "gemini-3.8-flash") + ":generateContent?key=" + String(apiKey);
            var command =
                'cmd.exe /d /s /c ""curl.exe" -sS --connect-timeout 15 --max-time 90 ' +
                '-X POST -H "Content-Type: application/json" ' +
                '--data-binary "@' + requestFile.fsName + '" --output "' +
                responseFile.fsName + '" "' + url + '""';
            var curlMessage = trimString(system.callSystem(command) || "");

            responseFile.encoding = "UTF-8";
            if (!responseFile.exists || !responseFile.open("r")) {
                throw new Error("Gemini returned no response." + (curlMessage ? "\n" + curlMessage : ""));
            }
            var response = responseFile.read();
            responseFile.close();
            if (!trimString(response)) {
                throw new Error("Gemini returned an empty response." + (curlMessage ? "\n" + curlMessage : ""));
            }
            return String(response || "");
        } catch (eGeminiCall) {
            return "{\"error\":{\"message\":\"" + qtGeminiJsonEscape(eGeminiCall.toString()) + "\"}}";
        } finally {
            try { if (requestFile && requestFile.exists) requestFile.remove(); } catch (eRemoveGeminiRequest) {}
            try { if (responseFile && responseFile.exists) responseFile.remove(); } catch (eRemoveGeminiResponse) {}
        }
    }

    function qtGeminiBuildRawRequest(systemText, promptText) {
        var combined = String(systemText || "") + "\n\nUSER REQUEST:\n" + String(promptText || "");
        return "{\"contents\":[{\"role\":\"user\",\"parts\":[{\"text\":\"" +
            qtGeminiJsonEscape(combined) +
            "\"}]}],\"generationConfig\":{\"temperature\":0.3}}";
    }

    function qtGeminiCallRaw(apiKey, modelName, systemText, promptText) {
        var requestFile = null;
        var responseFile = null;
        try {
            var stamp = new Date().getTime();
            requestFile = new File(Folder.temp.fsName + "/BipinStudio_AI_Request_" + stamp + ".json");
            responseFile = new File(Folder.temp.fsName + "/BipinStudio_AI_Response_" + stamp + ".txt");
            requestFile.encoding = "UTF-8";
            if (!requestFile.open("w")) throw new Error("Could not prepare the Gemini request.");
            requestFile.write(qtGeminiBuildRawRequest(systemText, promptText));
            requestFile.close();
            var url = "https://generativelanguage.googleapis.com/v1beta/models/" +
                String(modelName || "gemini-3.8-flash") + ":generateContent?key=" + String(apiKey);
            var command =
                'cmd.exe /d /s /c ""curl.exe" -sS --connect-timeout 15 --max-time 90 ' +
                '-X POST -H "Content-Type: application/json" ' +
                '--data-binary "@' + requestFile.fsName + '" --output "' +
                responseFile.fsName + '" "' + url + '""';
            var curlMessage = trimString(system.callSystem(command) || "");
            responseFile.encoding = "UTF-8";
            if (!responseFile.exists || !responseFile.open("r")) {
                throw new Error("Gemini returned no response." + (curlMessage ? "\n" + curlMessage : ""));
            }
            var response = responseFile.read();
            responseFile.close();
            if (!trimString(response)) throw new Error("Gemini returned an empty response.");
            return String(response || "");
        } catch (eGeminiRaw) {
            return "{\"error\":{\"message\":\"" + qtGeminiJsonEscape(eGeminiRaw.toString()) + "\"}}";
        } finally {
            try { if (requestFile && requestFile.exists) requestFile.remove(); } catch (eRemoveAIRequest) {}
            try { if (responseFile && responseFile.exists) responseFile.remove(); } catch (eRemoveAIResponse) {}
        }
    }

    function qtGeminiParseJsonText(rawText) {
        var raw = String(rawText || "").replace(/^\uFEFF/, "");
        raw = raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "");
        raw = trimString(raw);

        // curl or an API proxy can prepend diagnostics. Keep the JSON object
        // itself instead of failing on harmless leading/trailing text.
        var firstObject = raw.indexOf("{");
        var lastObject = raw.lastIndexOf("}");
        if (firstObject >= 0 && lastObject > firstObject) {
            raw = raw.substring(firstObject, lastObject + 1);
        }

        try {
            if (typeof JSON !== "undefined" && JSON.parse) return JSON.parse(raw);
            return eval("(" + raw + ")");
        } catch (eParseGeminiJson) {
            var preview = raw.substring(0, 500);
            throw new Error("Invalid JSON returned by Gemini.\n\nResponse preview:\n" + preview);
        }
    }

    function qtGeminiExtractResponseText(responseText) {
        var parsed = qtGeminiParseJsonText(responseText);
        if (parsed && parsed.error) {
            throw new Error(parsed.error.message || "Gemini API request failed.");
        }
        try {
            var parts = parsed.candidates[0].content.parts;
            var text = "";
            for (var i = 0; i < parts.length; i++) text += String(parts[i].text || "");
            if (!text) throw new Error("Gemini returned an empty answer.");
            return text;
        } catch (eReadGeminiAnswer) {
            throw new Error("Gemini returned no usable answer.");
        }
    }

    function qtGeminiParsePlan(responseText) {
        var text = qtGeminiExtractResponseText(responseText);
        var plan = qtGeminiParseJsonText(text);
        if (!plan || !(plan.actions instanceof Array)) {
            throw new Error("Gemini returned no action list.");
        }
        return plan;
    }

    function qtGeminiFindLayers(comp, target) {
        var selected = snapshotLayerArray(comp.selectedLayers);
        var text = String(target || "").toLowerCase();
        if (!text || text === "selected" || text === "selected layer" || text === "selected layers") {
            return selected;
        }
        var out = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            if (String(layer.name || "").toLowerCase() === text ||
                String(i) === text) out.push(layer);
        }
        return out;
    }

    function qtGeminiFindProperty(layer, propertyName) {
        var map = {
            "position": "ADBE Position",
            "scale": "ADBE Scale",
            "rotation": "ADBE Rotate Z",
            "opacity": "ADBE Opacity",
            "anchor point": "ADBE Anchor Point",
            "anchorpoint": "ADBE Anchor Point",
            "x rotation": "ADBE Rotate X",
            "y rotation": "ADBE Rotate Y",
            "z rotation": "ADBE Rotate Z",
            "orientation": "ADBE Orientation"
        };
        var prop = null;
        try {
            var tr = layer.property("ADBE Transform Group");
            var key = String(propertyName || "").toLowerCase();
            if (tr && map[key]) prop = tr.property(map[key]);
        } catch (eFindGeminiProperty) {}
        if (!prop) {
            try { prop = layer.property(propertyName); } catch (eDirectFindGeminiProperty) {}
        }
        return prop;
    }

    function qtGeminiActionTime(comp, action, value, fallback) {
        var time = value === undefined || value === null ? fallback : Number(value);
        if (!isFinite(time)) time = fallback;
        if (action && action.relativeToPlayhead) time += comp.time;
        return Math.max(0, Math.min(comp.duration, time));
    }

    function qtGeminiApplyCurve(prop, firstKey, lastKey, curve) {
        if (!prop || !curve || curve.length !== 4 || firstKey === lastKey) return;
        var x1 = Math.max(.001, Math.min(.999, Number(curve[0])));
        var y1 = Number(curve[1]);
        var x2 = Math.max(.001, Math.min(.999, Number(curve[2])));
        var y2 = Number(curve[3]);
        var dt = prop.keyTime(lastKey) - prop.keyTime(firstKey);
        if (!(dt > 0)) return;
        var v0 = prop.keyValue(firstKey), v1 = prop.keyValue(lastKey);
        var dim = getTemporalEaseDimension(prop), newOut = [], newIn = [];
        var oldIn = prop.keyInTemporalEase(firstKey), oldOut = prop.keyOutTemporalEase(lastKey);
        for (var d = 0; d < dim; d++) {
            var a = (v0 instanceof Array) ? Number(v0[Math.min(d, v0.length - 1)]) : Number(v0);
            var b = (v1 instanceof Array) ? Number(v1[Math.min(d, v1.length - 1)]) : Number(v1);
            var delta = b - a;
            var startSpeed = Math.abs(delta) < 1e-8 ? 0 : (delta / dt) * (y1 / x1);
            var endSpeed = Math.abs(delta) < 1e-8 ? 0 : (delta / dt) * ((1 - y2) / (1 - x2));
            newOut.push(new KeyframeEase(startSpeed, Math.max(.1, Math.min(100, x1 * 100))));
            newIn.push(new KeyframeEase(endSpeed, Math.max(.1, Math.min(100, (1 - x2) * 100))));
        }
        prop.setInterpolationTypeAtKey(firstKey, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
        prop.setInterpolationTypeAtKey(lastKey, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
        prop.setTemporalEaseAtKey(firstKey, oldIn, newOut);
        prop.setTemporalEaseAtKey(lastKey, newIn, oldOut);
    }

    function qtGeminiApplyEasing(prop, keyIndices, easing) {
        if (!prop || !keyIndices || !keyIndices.length) return;
        var curve = easing instanceof Array ? easing : null;
        var name = curve ? "curve" : String(easing || "ease").toLowerCase();
        if (curve && keyIndices.length > 1) {
            for (var c = 0; c < keyIndices.length - 1; c++) {
                qtGeminiApplyCurve(prop, keyIndices[c], keyIndices[c + 1], curve);
            }
            return;
        }
        for (var i = 0; i < keyIndices.length; i++) {
            var keyIndex = keyIndices[i];
            if (name === "hold") {
                prop.setInterpolationTypeAtKey(keyIndex, KeyframeInterpolationType.HOLD, KeyframeInterpolationType.HOLD);
            } else if (name === "linear") {
                prop.setInterpolationTypeAtKey(keyIndex, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
            } else {
                try {
                    prop.setInterpolationTypeAtKey(keyIndex, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
                    var dim = getTemporalEaseDimension(prop);
                    prop.setTemporalEaseAtKey(keyIndex, buildEaseArray(dim, 0, 33.333), buildEaseArray(dim, 0, 33.333));
                } catch (eGeminiEase) {}
            }
        }
    }

    function qtGeminiApplyPlan(comp, plan) {
        var logs = [];
        var applied = 0;
        if (!plan || !(plan.actions instanceof Array)) return logs;

        app.beginUndoGroup("Gemini Animation Assistant");
        try {
            for (var i = 0; i < plan.actions.length; i++) {
                var action = plan.actions[i] || {};
                var layers = qtGeminiFindLayers(comp, action.layer);
                if (!layers || layers.length === 0) {
                    logs.push("Skipped: no matching layer for action " + (i + 1));
                    continue;
                }

                for (var l = 0; l < layers.length; l++) {
                    var layer = layers[l];
                    var type = String(action.type || "").toLowerCase();
                    if (type === "animate_property") {
                        var animatedProp = qtGeminiFindProperty(layer, action.property);
                        if (!animatedProp || !animatedProp.canVaryOverTime) {
                            logs.push("Skipped: unsupported property " + action.property);
                            continue;
                        }
                        var startFallback = action.relativeToPlayhead ? 0 : comp.time;
                        var endFallback = action.relativeToPlayhead ? 1 : comp.time + 1;
                        var startTime = qtGeminiActionTime(comp, action, action.startTime, startFallback);
                        var endTime = qtGeminiActionTime(comp, action, action.endTime, endFallback);
                        if (endTime < startTime) { var swapTime = startTime; startTime = endTime; endTime = swapTime; }
                        animatedProp.setValueAtTime(startTime, action.startValue);
                        animatedProp.setValueAtTime(endTime, action.endValue);
                        var firstKey = animatedProp.nearestKeyIndex(startTime);
                        var lastKey = animatedProp.nearestKeyIndex(endTime);
                        qtGeminiApplyEasing(animatedProp, [firstKey, lastKey], action.curve || action.easing || "ease");
                        logs.push("Applied animation: " + layer.name + " → " + action.property);
                        applied++;
                    } else if (type === "set_keyframes") {
                        var keyProp = qtGeminiFindProperty(layer, action.property);
                        var keys = action.keys || [];
                        if (!keyProp || !keyProp.canVaryOverTime || !(keys instanceof Array) || !keys.length) {
                            logs.push("Skipped: invalid keyframe action for " + action.property);
                            continue;
                        }
                        var keyIndices = [];
                        for (var q = 0; q < keys.length; q++) {
                            var keyTime = qtGeminiActionTime(comp, action, keys[q].time, action.relativeToPlayhead ? 0 : comp.time);
                            keyProp.setValueAtTime(keyTime, keys[q].value);
                            keyIndices.push(keyProp.nearestKeyIndex(keyTime));
                        }
                        keyIndices.sort(function(a, b) { return a - b; });
                        qtGeminiApplyEasing(keyProp, keyIndices, action.curve || action.easing || "ease");
                        logs.push("Added " + keyIndices.length + " keyframes: " + layer.name + " → " + action.property);
                        applied++;
                    } else if (type === "remove_keyframes") {
                        var removeProp = qtGeminiFindProperty(layer, action.property);
                        if (!removeProp || removeProp.numKeys === undefined) {
                            logs.push("Skipped: unsupported property " + action.property);
                            continue;
                        }
                        var removeStart = action.startTime === undefined ? null : qtGeminiActionTime(comp, action, action.startTime, 0);
                        var removeEnd = action.endTime === undefined ? null : qtGeminiActionTime(comp, action, action.endTime, comp.duration);
                        var removed = 0;
                        for (var rk = removeProp.numKeys; rk >= 1; rk--) {
                            var kt = removeProp.keyTime(rk);
                            if ((removeStart === null || kt >= removeStart) && (removeEnd === null || kt <= removeEnd)) {
                                removeProp.removeKey(rk);
                                removed++;
                            }
                        }
                        logs.push("Removed " + removed + " keyframes: " + layer.name + " → " + action.property);
                        applied++;
                    } else if (type === "set_property") {
                        var setProp = qtGeminiFindProperty(layer, action.property);
                        if (!setProp) {
                            logs.push("Skipped: unsupported property " + action.property);
                            continue;
                        }
                        if (action.time !== undefined && setProp.canVaryOverTime) {
                            setProp.setValueAtTime(qtGeminiActionTime(comp, action, action.time, action.relativeToPlayhead ? 0 : comp.time), action.value);
                        } else {
                            setProp.setValue(action.value);
                        }
                        logs.push("Set property: " + layer.name + " → " + action.property);
                        applied++;
                    } else if (type === "set_expression") {
                        var expressionProp = qtGeminiFindProperty(layer, action.property);
                        if (!expressionProp) {
                            logs.push("Skipped: expression property not found " + action.property);
                            continue;
                        }
                        expressionProp.expression = String(action.expression || "");
                        expressionProp.expressionEnabled = true;
                        logs.push("Set expression: " + layer.name + " → " + action.property);
                        applied++;
                    } else if (type === "add_effect") {
                        var effectParade = layer.property("ADBE Effect Parade");
                        var newEffect = effectParade && effectParade.addProperty(String(action.effect || ""));
                        if (!newEffect) {
                            logs.push("Skipped: effect not available " + action.effect);
                            continue;
                        }
                        var effectProps = action.properties || {};
                        for (var effectKey in effectProps) {
                            if (!effectProps.hasOwnProperty(effectKey)) continue;
                            var effectProp = newEffect.property(effectKey);
                            if (effectProp) {
                                try { effectProp.setValue(effectProps[effectKey]); } catch (eSetEffectGemini) {}
                            }
                        }
                        logs.push("Added effect: " + layer.name + " → " + action.effect);
                        applied++;
                    } else if (type === "set_text") {
                        var textProp = layer.property("ADBE Text Properties");
                        textProp = textProp && textProp.property("ADBE Text Document");
                        if (!textProp) {
                            logs.push("Skipped: " + layer.name + " is not a text layer.");
                            continue;
                        }
                        var document = textProp.value;
                        document.text = String(action.text || "");
                        textProp.setValue(document);
                        logs.push("Changed text: " + layer.name);
                        applied++;
                    } else if (type === "rename_layer") {
                        layer.name = String(action.name || layer.name);
                        logs.push("Renamed layer: " + layer.name);
                        applied++;
                    } else {
                        logs.push("Skipped unsupported action: " + action.type);
                    }
                }
            }
        } catch (eApplyGeminiPlan) {
            logs.push("Stopped: " + eApplyGeminiPlan.toString());
        }
        app.endUndoGroup();
        logs.push("");
        logs.push("Applied actions: " + applied);
        return logs;
    }

    function qtGeminiPlanSummary(plan) {
        var lines = [];
        lines.push("SUMMARY");
        lines.push(String(plan.summary || "Gemini returned an action plan."));
        lines.push("");
        lines.push("ACTIONS");
        for (var i = 0; i < plan.actions.length; i++) {
            var a = plan.actions[i] || {};
            var target = a.layer ? String(a.layer) : "selected";
            var detail = a.property || a.effect || a.type || "action";
            lines.push((i + 1) + ". " + a.type + " — " + target + " — " + detail);
        }
        lines.push("");
        lines.push("Review the plan, then click Apply Plan.");
        return lines.join("\n");
    }

    function openGeminiAssistantWindow() {
        var comp = getActiveComp();
        if (!comp) return;

        var dlg = new Window("dialog", "EDIT-GPT");
        dlg.orientation = "column";
        dlg.alignChildren = ["fill", "top"];
        dlg.spacing = 6;
        dlg.margins = 9;
        dlg.preferredSize = [560, 610];

        var ink = [0.88, 0.88, 0.92, 1];
        var muted = [0.52, 0.52, 0.58, 1];
        var purple = [0.38, 0.37, 0.95, 1];
        var panelBlack = [0.045, 0.045, 0.055, 1];
        var codeBlack = [0.025, 0.025, 0.032, 1];

        function styleGemini(control, foreground, background, fontSize, bold) {
            try {
                var g = control.graphics;
                if (foreground) g.foregroundColor = g.newPen(g.PenType.SOLID_COLOR, foreground, 1);
                if (background) g.backgroundColor = g.newBrush(g.BrushType.SOLID_COLOR, background);
                if (fontSize) g.font = ScriptUI.newFont("Arial", bold ? "BOLD" : "REGULAR", fontSize);
            } catch (eStyleGemini) {}
        }

        try { dlg.graphics.backgroundColor = dlg.graphics.newBrush(dlg.graphics.BrushType.SOLID_COLOR, panelBlack); } catch (eDlgGeminiBg) {}

        var header = dlg.add("group");
        header.orientation = "row";
        header.alignChildren = ["left", "center"];
        header.alignment = ["fill", "top"];
        var brand = header.add("statictext", undefined, "EDIT-GPT");
        brand.preferredSize = [105, 30];
        styleGemini(brand, ink, null, 16, true);
        var aeBadge = header.add("statictext", undefined, "AE");
        aeBadge.preferredSize = [28, 18];
        styleGemini(aeBadge, muted, [0.12, 0.12, 0.15, 1], 9, true);
        var headerSpacer = header.add("statictext", undefined, "");
        headerSpacer.alignment = ["fill", "center"];
        var keyState = header.add("statictext", undefined,
            qtGeminiReadSetting("apiKey", "") ? "Ready" : "API key needed");
        keyState.preferredSize = [82, 22];
        keyState.justify = "right";
        styleGemini(keyState, muted, null, 9, false);
        var plusBtn = header.add("button", undefined, "+");
        plusBtn.preferredSize = [34, 28];
        styleGemini(plusBtn, ink, [0.10, 0.10, 0.13, 1], 16, true);
        var settingsBtn = header.add("button", undefined, "⚙");
        settingsBtn.preferredSize = [34, 28];
        styleGemini(settingsBtn, muted, [0.10, 0.10, 0.13, 1], 13, false);

        dlg.add("panel", undefined, undefined).preferredSize.height = 1;

        var tabs = dlg.add("group");
        tabs.orientation = "row";
        tabs.alignChildren = ["left", "center"];
        var codeTab = tabs.add("button", undefined, "</> CODE");
        codeTab.preferredSize = [105, 30];
        var askTab = tabs.add("button", undefined, "◉ ASK");
        askTab.preferredSize = [80, 30];
        var tabSpacer = tabs.add("statictext", undefined, "");
        tabSpacer.alignment = ["fill", "center"];
        var tabStatus = tabs.add("statictext", undefined, "Ready");
        tabStatus.preferredSize = [70, 22];
        tabStatus.justify = "right";
        styleGemini(codeTab, ink, [0.12, 0.12, 0.16, 1], 10, true);
        styleGemini(askTab, muted, null, 10, true);
        styleGemini(tabStatus, muted, null, 9, false);

        var promptEdit = dlg.add("edittext", undefined, "", { multiline: true, scrolling: true });
        promptEdit.preferredSize = [540, 68];
        promptEdit.helpTip = "Example: Zoom the selected layer from 100% to 135% over two seconds with easy easing.";
        styleGemini(promptEdit, ink, codeBlack, 11, false);

        var askRow = dlg.add("group");
        askRow.orientation = "row";
        askRow.alignChildren = ["left", "center"];
        var askHint = askRow.add("statictext", undefined, "Describe the edit for Gemini");
        askHint.alignment = ["fill", "center"];
        styleGemini(askHint, muted, null, 9, false);
        var askBtn = askRow.add("button", undefined, "ASK");
        askBtn.preferredSize = [70, 24];
        styleGemini(askBtn, ink, [0.12, 0.12, 0.16, 1], 9, true);

        var codeBox = dlg.add("listbox", undefined, [], { multiselect: false });
        codeBox.preferredSize = [540, 310];
        codeBox.alignment = ["fill", "fill"];
        styleGemini(codeBox, ink, codeBlack, 11, false);
        var outputText = "Selected-layer context will be sent with your prompt.\n\nNo plan generated yet.";
        function setCodeText(text) {
            outputText = String(text || "");
            codeBox.removeAll();
            var lines = outputText.split(/\r?\n/);
            if (lines.length === 0) lines = [""];
            for (var i = 0; i < lines.length; i++) codeBox.add("item", lines[i]);
        }
        setCodeText(outputText);

        var status = dlg.add("statictext", undefined, "Ready");
        status.alignment = ["fill", "top"];
        styleGemini(status, muted, null, 9, false);

        var applyBtn = dlg.add("button", undefined, "▶  RUN & APPLY");
        applyBtn.preferredSize = [540, 38];
        applyBtn.alignment = ["fill", "top"];
        styleGemini(applyBtn, [1, 1, 1, 1], purple, 11, true);
        applyBtn.enabled = false;

        var currentPlan = null;
        var currentMode = "code";
        var sessionApiKey = "";
        var sessionModel = qtGeminiReadSetting("model", "gemini-3.8-flash");

        function openGeminiSettings() {
            var settings = new Window("dialog", "Gemini Settings");
            settings.orientation = "column";
            settings.alignChildren = ["fill", "top"];
            settings.spacing = 7;
            settings.margins = 12;
            settings.add("statictext", undefined, "Gemini API key");
            var keyEdit = settings.add("edittext", undefined,
                sessionApiKey || qtGeminiReadSetting("apiKey", ""), { password: true });
            keyEdit.preferredSize = [360, 24];
            settings.add("statictext", undefined, "Model");
            var modelEdit = settings.add("edittext", undefined, sessionModel);
            modelEdit.preferredSize = [240, 24];
            var saveCb = settings.add("checkbox", undefined, "Save API key locally");
            saveCb.value = !!qtGeminiReadSetting("apiKey", "");
            var row = settings.add("group");
            row.orientation = "row";
            row.alignment = ["right", "center"];
            var saveBtn = row.add("button", undefined, "Save", { name: "ok" });
            var cancelBtn = row.add("button", undefined, "Cancel", { name: "cancel" });
            saveBtn.onClick = function () {
                sessionApiKey = trimString(keyEdit.text || "");
                sessionModel = trimString(modelEdit.text || "gemini-3.8-flash");
                if (saveCb.value) {
                    qtGeminiSaveSetting("apiKey", sessionApiKey);
                    qtGeminiSaveSetting("model", sessionModel);
                }
                keyState.text = sessionApiKey ? "Ready" : "API key needed";
                settings.close();
            };
            cancelBtn.onClick = function () { settings.close(); };
            try { settings.center(); } catch (eCenterGeminiSettings) {}
            settings.show();
        }

        function askGemini() {
            var apiKey = sessionApiKey || trimString(qtGeminiReadSetting("apiKey", ""));
            var prompt = trimString(promptEdit.text || "");
            if (!apiKey) {
                openGeminiSettings();
                return;
            }
            if (!prompt) {
                alert("Describe what you want Gemini to do.");
                return;
            }
            tabStatus.text = "Working";
            status.text = currentMode === "ask" ? "Getting guidance..." : "Generating action plan...";
            setCodeText("Preparing selected-layer context...");
            try {
                var response = qtGeminiCallApi(
                    apiKey, sessionModel, prompt, qtGeminiBuildContext(comp), currentMode
                );
                if (currentMode === "ask") {
                    currentPlan = null;
                    setCodeText(qtGeminiExtractResponseText(response));
                    applyBtn.enabled = false;
                    applyBtn.text = "▶  ASK FOR GUIDANCE";
                    status.text = "Guidance ready. No layer attributes were changed.";
                } else {
                    currentPlan = qtGeminiParsePlan(response);
                    setCodeText(qtGeminiPlanSummary(currentPlan));
                    applyBtn.enabled = true;
                    applyBtn.text = "▶  RUN & APPLY";
                    status.text = "Plan ready. Review it before applying.";
                }
                tabStatus.text = "Ready";
            } catch (eGeminiAssistant) {
                currentPlan = null;
                applyBtn.enabled = false;
                setCodeText("Gemini request failed:\n\n" + eGeminiAssistant.toString());
                tabStatus.text = "Error";
                status.text = "Failed";
            }
        }

        codeTab.onClick = function () {
            currentMode = "code";
            styleGemini(codeTab, ink, [0.12, 0.12, 0.16, 1], 10, true);
            styleGemini(askTab, muted, null, 10, true);
            askHint.text = "Describe the edit for Gemini";
            askBtn.text = "RUN";
            applyBtn.text = "▶  RUN & APPLY";
            try { dlg.layout.layout(true); } catch (eLayoutCodeTab) {}
            codeBox.active = true;
        };
        askTab.onClick = function () {
            currentMode = "ask";
            styleGemini(askTab, ink, [0.12, 0.12, 0.16, 1], 10, true);
            styleGemini(codeTab, muted, null, 10, true);
            askHint.text = "Ask Gemini for an explanation or workflow";
            askBtn.text = "ASK";
            applyBtn.text = "▶  ASK FOR GUIDANCE";
            applyBtn.enabled = false;
            try { dlg.layout.layout(true); } catch (eLayoutAskTab) {}
            promptEdit.active = true;
        };
        askBtn.onClick = askGemini;
        applyBtn.onClick = function () {
            if (currentMode === "ask") {
                askGemini();
                return;
            }
            if (!currentPlan) return;
            var logs = qtGeminiApplyPlan(comp, currentPlan);
            setCodeText(outputText + "\n\n" + logs.join("\n"));
            status.text = "Plan applied inside one undo group.";
            tabStatus.text = "Applied";
            applyBtn.enabled = false;
        };
        plusBtn.onClick = function () {
            promptEdit.text = "";
            setCodeText("New request.\n\nClick ASK and describe an animation or layer edit.");
            currentPlan = null;
            applyBtn.enabled = false;
            applyBtn.text = currentMode === "ask" ? "▶  ASK FOR GUIDANCE" : "▶  RUN & APPLY";
            status.text = "Ready";
        };
        settingsBtn.onClick = openGeminiSettings;

        try { dlg.center(); } catch (eCenterGemini) {}
        dlg.show();
    }

    function buildUI(host) {
        // Visual tuning block: tweak these values for quick re-layout on request.
        var uiTuning = {
            anchorPanelInnerLeftPad: 6,
            anchorAlignRowGap: 0,
            alignBtnW: 26,
            alignBtnH: 20,
            alignLeftIcon: "⇤",
            alignRightIcon: "⇥"
        };

        var root = host.add("group");
        root.orientation = "column";
        root.alignChildren = ["left", "top"];
        root.alignment = ["fill", "fill"];
        root.spacing = 4;
        root.margins = 6;

        var wideGridButtons = [];
        var compactGridButtons = [];
        var wideGridRows = [];
        var compactGridRows = [];
        var anchorButtons = [];
        var currentSolidColor = [0, 0, 0]; // default black

        var header = root.add("group");
        header.orientation = "column";
        header.alignChildren = ["left", "top"];
        header.alignment = ["left", "top"];
        header.spacing = 0;

        var brand = header.add("statictext", undefined, "Quick Tools");
        brand.alignment = ["left", "top"];
        try {
            brand.graphics.font = ScriptUI.newFont("Arial", "BOLD", 18);
            brand.graphics.foregroundColor = brand.graphics.newPen(
                brand.graphics.PenType.SOLID_COLOR,
                [0.92, 0.72, 0.28, 1.0],
                1
            );
        } catch (e) {}

        root.add("panel", undefined, undefined, { borderStyle: "sunken" }).preferredSize.height = 1;

        function addRow(parent) {
            var container = parent || root;
            var row = container.add("group");
            row.orientation = "row";
            row.alignChildren = ["left", "center"];
            row.alignment = ["fill", "top"];
            row.spacing = 3;
            return row;
        }

        // Lightweight purple visual treatment for native ScriptUI buttons.
        // It only changes drawing; click handlers, shortcuts, and behavior
        // remain native and unchanged.
        var buttons = [
            { txt: "PREC", tip: "Pre-compose selected layers (Shift: combine all)", run: function () {
                var comp = getActiveComp();
                if (!comp) return;
                var layers = getSelectedLayers(comp);
                if (!layers) return;
                var combineAll = ScriptUI.environment.keyboardState.shiftKey;
                app.beginUndoGroup("Pre-compose");
                try {
                    var indices = [];
                    for (var i = 0; i < layers.length; i++) indices.push(layers[i].index);

                    if (combineAll && indices.length > 1) {
                        // Shift+Click: combine every selected layer into one precomp.
                        indices.sort(function (a, b) { return a - b; });

                        var desiredIn = layers[0].inPoint;
                        var desiredOut = layers[0].outPoint;
                        for (var s = 1; s < layers.length; s++) {
                            if (layers[s].inPoint < desiredIn) desiredIn = layers[s].inPoint;
                            if (layers[s].outPoint > desiredOut) desiredOut = layers[s].outPoint;
                        }

                        var preName = "Precomp_" + layers.length + "L";
                        // Keep AE native precompose timing for Shift+PREC.
                        var precompItemAll = comp.layers.precompose(indices, preName, true);

                        var precompLayerAll = null;
                        for (var cl = 1; cl <= comp.numLayers; cl++) {
                            try {
                                if (comp.layer(cl).source === precompItemAll) {
                                    precompLayerAll = comp.layer(cl);
                                    break;
                                }
                            } catch (eFind) {}
                        }

                        if (precompLayerAll) {
                            // Shift inner timing to 0-based span while preserving clip visibility.
                            normalizePrecompSourceAndBounds(precompLayerAll, desiredIn, desiredOut);
                        }
                    } else {
                        // Normal click: precompose layers one by one.
                        // Loop backwards to keep indices stable while precomposing.
                        indices.sort(function (a, b) { return b - a; });

                        for (var j = 0; j < indices.length; j++) {
                            var idx = indices[j];
                            var layer = comp.layer(idx);

                            var inP = layer.inPoint;
                            var outP = layer.outPoint;
                            var originalName = layer.name;

                            // Precompose (move attributes) and capture the new comp.
                            var precompItem = comp.layers.precompose([idx], originalName + "_Comp", true);

                            // The new precomp layer replaces the original layer at the same index.
                            var precompLayer = comp.layer(idx);

                            // Shift inner layer so visible segment starts at 0 inside precomp.
                            var innerLayer = null;
                            try { innerLayer = precompItem.layer(1); } catch (eInner) { innerLayer = null; }
                            if (innerLayer) {
                                innerLayer.startTime -= inP;
                            }

                            // Trim precomp duration exactly to selected visible span.
                            var newDur = Math.max(precompItem.frameDuration, outP - inP);
                            precompItem.duration = newDur;

                            // Keep precomp layer source-time mapping aligned with original clip timing.
                            precompLayer.startTime += inP;
                        }
                    }
                } catch (e) {
                    alert("Pre-compose failed: " + e.toString());
                }
                app.endUndoGroup();
            }},
            { txt: "UNPC", tip: "Un-precompose selected precomp layers (V1)", run: function () {
                var comp = getActiveComp();
                if (!comp) return;
                app.beginUndoGroup("Unprecompose Layers");
                try {
                    unprecomposeSelectedLayers(comp);
                } catch (e) {
                    alert("UNPC failed: " + e.toString());
                }
                app.endUndoGroup();
            }},
            { txt: "SEQN", tip: "Sequence selected layers (Shift: staircase)", run: function () {
                var comp = getActiveComp();
                if (!comp) return;
                var layers = getSelectedLayers(comp);
                if (!layers || layers.length < 2) {
                    alert("Select 2 or more layers.");
                    return;
                }
                app.beginUndoGroup("Sequence Layers");
                try {
                    // Timeline order is shared by both modes. Shift adds a
                    // staircase to the layer stack after the timing is set.
                    var ordered = [];
                    for (var l = 0; l < layers.length; l++) ordered.push(layers[l]);

                    ordered.sort(function (a, b) {
                        if (a.inPoint < b.inPoint) return -1;
                        if (a.inPoint > b.inPoint) return 1;
                        return a.index - b.index;
                    });

                    // Start sequencing from first layer's end.
                    var currentTime = ordered[0].outPoint;

                    for (var i = 1; i < ordered.length; i++) {
                        var layer = ordered[i];

                        // Preserve trims while snapping each next clip to previous outPoint.
                        layer.startTime = currentTime - (layer.inPoint - layer.startTime);
                        currentTime = layer.outPoint;
                    }

                    if (ScriptUI.environment.keyboardState.shiftKey) {
                        for (var s = ordered.length - 1; s >= 0; s--) {
                            try { ordered[s].moveToBeginning(); } catch (eStair) {}
                        }
                    }
                } catch (e) {
                    alert("Sequence failed: " + e.toString());
                }
                app.endUndoGroup();
            }},
            { txt: "TEXT", tip: "Create text layer", run: function () {
                var comp = getActiveComp();
                if (!comp) return;
                app.beginUndoGroup("Create Text");
                try {
                    var ref = getSmartReferenceLayer(comp);
                    var t = comp.layers.addText("Text");
                    applyReferenceTiming(t, ref);
                } catch (e) {
                    alert("Text failed: " + e.toString());
                }
                app.endUndoGroup();
            }},
            { txt: "ADJT", tip: "Create adjustment layer", run: function () {
                var comp = getActiveComp();
                if (!comp) return;
                app.beginUndoGroup("Create Adjustment");
                try {
                    var ref = getSmartReferenceLayer(comp);
                    var lyr = comp.layers.addSolid([0.5, 0.5, 0.5], "Adjustment", comp.width, comp.height, comp.pixelAspect);
                    lyr.adjustmentLayer = true;
                    normalizeLayerToCompFrame(lyr, comp);
                    applyReferenceTiming(lyr, ref);
                } catch (e) {
                    alert("Adjustment failed: " + e.toString());
                }
                app.endUndoGroup();
            }},
            { txt: "NULL", tip: "Create null object", run: function () {
                var comp = getActiveComp();
                if (!comp) return;
                app.beginUndoGroup("Create Null");
                try {
                    var ref = getSmartReferenceLayer(comp);
                    var n = comp.layers.addNull();
                    applyReferenceTiming(n, ref);
                } catch (e) {
                    alert("Null failed: " + e.toString());
                }
                app.endUndoGroup();
            }},
            { txt: "EASE", tip: "Easy Ease selected keyframes", run: function () {
                var comp = getActiveComp();
                if (!comp) return;
                var layers = getSelectedLayers(comp);
                if (!layers) return;
                app.beginUndoGroup("Easy Ease");
                try {
                    var changed = 0;
                    for (var i = 0; i < layers.length; i++) {
                        var props = getEaseTargetPropertiesForLayer(layers[i]);
                        for (var p = 0; p < props.length; p++) {
                            changed += applyEaseToProperty(props[p], 33.33, 33.33, true);
                        }
                    }
                    if (changed === 0) {
                        debugToast("EASE: 0 keys eased");
                        alert("Select a layer/property with keyframes first.");
                    } else {
                        debugToast("EASE: " + changed + " key(s) eased");
                    }
                } catch (e) {
                    alert("Easy Ease failed: " + e.toString());
                }
                app.endUndoGroup();
            }},
            { txt: "KEYF", tip: "Stretch selected keys to layer bounds (Shift: stretch eased keys only)", run: function () {
                var comp = getActiveComp();
                if (!comp) return;
                var layers = getSelectedLayers(comp);
                if (!layers) return;
                var easedOnlyMode = ScriptUI.environment.keyboardState.shiftKey;
                app.beginUndoGroup(easedOnlyMode ? "Stretch Eased Keys To Layer" : "Stretch Keys To Layer");
                try {
                    var changed = 0;
                    for (var i = 0; i < layers.length; i++) {
                        var layer = layers[i];
                        var props = getTargetPropertiesForLayer(layer);
                        var selectedTimes = collectSelectedKeyTimesFromProperties(props);
                        var useSelectedMode = (selectedTimes.length >= 2);

                        var selStart = 0;
                        var selEnd = 0;
                        if (useSelectedMode) {
                            selectedTimes.sort(function (a, b) { return a - b; });
                            selStart = selectedTimes[0];
                            selEnd = selectedTimes[selectedTimes.length - 1];
                        }

                        for (var p = 0; p < props.length; p++) {
                            var stretchOpts;
                            var easedIndices = null;

                            if (easedOnlyMode) {
                                if (useSelectedMode) easedIndices = collectEasedKeyIndices(props[p], selStart, selEnd);
                                else easedIndices = collectEasedKeyIndices(props[p]);
                                if (!easedIndices || easedIndices.length < 1) continue;
                            }

                            if (useSelectedMode) {
                                stretchOpts = {
                                    // Selected keys define range; apply to all keyed properties in that range.
                                    selectedOnly: false,
                                    mapFromStart: selStart,
                                    mapFromEnd: selEnd,
                                    rangeStart: selStart,
                                    rangeEnd: selEnd
                                };
                            } else {
                                // Layer mode: no key selection, stretch all keys on each keyed property.
                                stretchOpts = { selectedOnly: false };
                            }

                            if (easedOnlyMode) {
                                stretchOpts.includeKeyIndices = easedIndices;
                            }

                            if (stretchPropertyKeysToLayerBounds(layer, props[p], stretchOpts)) {
                                changed++;
                            }
                        }
                    }
                    if (changed === 0) {
                        debugToast("KEYF: 0 properties stretched");
                        alert("KEYF: Nothing changed.\n\nUse either:\n1. Select at least 2 keyframes, or\n2. Select a layer with keyed properties.");
                    } else {
                        debugToast("KEYF: " + changed + " propert" + (changed === 1 ? "y" : "ies") + " stretched" + (easedOnlyMode ? " (eased keys only)" : ""));
                    }
                } catch (e) {
                    alert("Set key failed: " + e.toString());
                }
                app.endUndoGroup();
            }},
            { txt: "BEAT", tip: "Open BeatMarkPro marker window", run: function () {
                openBeatMarkProWindow();
            }},
            { txt: "TWIX", tip: "Apply Twixtor using gear settings", run: function () {
                var comp = getActiveComp();
                if (!comp) return;
                app.beginUndoGroup("Apply Twixtor Settings");
                try {
                    runTwixtorOnSelection(comp, toolSettings);
                } catch (e) {
                    alert("TWIX failed: " + e.toString());
                }
                app.endUndoGroup();
            }},
            { txt: "RMAP", tip: "Enable Time Remap and add one Hold keyframe per visible frame", run: function () {
                addPerFrameTimeRemapToSelectedLayers();
            }},
            { txt: "MP3", tip: "Convert selected video layers to MP3 and import", run: function () {
                openMP3Window();
            }},
            { txt: "FLAC", tip: "Convert FLAC files to lossless WAV, import them, and optionally add them to the active composition", run: function () {
                openFLACWindow();
            }},
            { txt: "CAPT", tip: "Auto captions from SRT (uses Dropify preset if selected)", run: function () {
                importSrtCaptionsToActiveComp();
            }},
            { txt: "CNTR", tip: "Apply robust counter slider + formatter to selected text layer", run: function () {
                applyCounterFormatterToSelectedTextLayer();
            }},
            { txt: "FONT", tip: "Open Font Replacer (Shift: apply Font Index slider tool)", run: function () {
                if (ScriptUI.environment.keyboardState.shiftKey) {
                    applyFontLoopToSelectedTextLayer();
                } else {
                    openFontReplacerWindow();
                }
            }},
            { txt: "Fit", tip: "Fit selected layers to the composition (Shift: cover the composition)", run: function () {
                var comp = getActiveComp();
                if (!comp) return;
                var layers = getSelectedLayers(comp);
                if (!layers) return;
                var coverMode = ScriptUI.environment.keyboardState.shiftKey;
                app.beginUndoGroup("Fit to Comp");
                try {
                    for (var i = 0; i < layers.length; i++) {
                        if (coverMode) fitLayerToCompCover(layers[i], comp);
                        else fitLayerToComp(layers[i], comp, false);
                    }
                } catch (eFit) {
                    alert("Fit to Comp failed: " + eFit.toString());
                }
                app.endUndoGroup();
            }},
            { txt: "C", tip: "Center selected layer(s) in view (Ctrl + Home)", run: function () {
                var comp = getActiveComp();
                if (!comp) return;
                var layers = getSelectedLayers(comp);
                if (!layers) return;
                app.beginUndoGroup("Center Layers In View");
                try {
                    var centered = moveSelectedLayersInPointToCompStart(comp, layers);
                    if (!centered) {
                        alert("Center in View: command not available or could not run.");
                    }
                } catch (eCenter) {
                    alert("Center in View failed: " + eCenter.toString());
                }
                app.endUndoGroup();
            }},
            { txt: "FRZ", tip: "Freeze at playhead: duplicate and freeze a copy, or use the original split-and-freeze mode", run: function () {
                openFreezeFrameWindow();
            }},
            { txt: "GEM", tip: "Ask Gemini for a safe animation or layer action plan", run: function () {
                openGeminiAssistantWindow();
            }},
            { txt: "PRESET", tip: "Export selected layer effects and keyframed values as an .ffx animation preset", run: function () {
                saveSelectedLayersAsAnimationPreset();
            }},
            { txt: "LIQ", tip: "Create a native gradient liquid-glass shape stack", run: function () {
                openLiquidGlassMaker();
            }},
            { txt: "PLUG", tip: "Check the active composition for missing and third-party effects", run: function () {
                openPluginCompatibilityWindow();
            }},
            { txt: "MISS", tip: "Find and relink offline footage in the project", run: function () {
                openMissingFootageChecker();
            }}
        ];

        var buttonGridWrap = root.add("group");
        buttonGridWrap.orientation = "stack";
        buttonGridWrap.alignment = ["fill", "top"];

        var wideGrid = buttonGridWrap.add("group");
        wideGrid.orientation = "column";
        wideGrid.alignChildren = ["fill", "top"];
        wideGrid.alignment = ["fill", "top"];
        wideGrid.spacing = 3;

        var compactGrid = buttonGridWrap.add("group");
        compactGrid.orientation = "column";
        compactGrid.alignChildren = ["fill", "top"];
        compactGrid.alignment = ["fill", "top"];
        compactGrid.spacing = 3;
        compactGrid.visible = false;

        function buildButtonGrid(parent, perRow, rowArr, btnArr) {
            var currentRow = null;
            for (var i = 0; i < buttons.length; i++) {
                if (i % perRow === 0) {
                    currentRow = addRow(parent);
                    rowArr.push(currentRow);
                }
                var b = currentRow.add("button", undefined, buttons[i].txt);
                b.preferredSize = [64, 22];
                b.minimumSize = [24, 21];
                b.helpTip = buttons[i].tip;
                b.onClick = buttons[i].run;
                btnArr.push(b);
            }
        }

        buildButtonGrid(wideGrid, 4, wideGridRows, wideGridButtons);
        buildButtonGrid(compactGrid, 2, compactGridRows, compactGridButtons);

        // Utility row kept for the action icons. Fit and Center are part of
        // the main grid so they can stay aligned with CAPT and FONT.
        var solRow = addRow(root);

        // Place action icons in their own responsive utility row.
        var actionRow = solRow.add("group");
        actionRow.orientation = "row";
        actionRow.alignChildren = ["left", "center"];
        actionRow.spacing = 0;

        var anchorWrap = root.add("group");
        anchorWrap.orientation = "row";
        anchorWrap.alignChildren = ["fill", "top"];
        anchorWrap.alignment = ["fill", "top"];
        anchorWrap.spacing = 4;

        var camCol = anchorWrap.add("group");
        camCol.orientation = "column";
        camCol.alignChildren = ["fill", "top"];
        camCol.spacing = 2;

        // Flexible spacer keeps the anchor grid aligned to the right edge of
        // the main four-column tool grid without affecting narrow resizing.
        var anchorSpacer = anchorWrap.add("group");
        anchorSpacer.orientation = "row";
        anchorSpacer.alignment = ["fill", "top"];
        anchorSpacer.minimumSize = [0, 0];
        anchorSpacer.preferredSize = [0, 22];
        anchorSpacer.maximumSize = [10000, 22];

        var anchorCol = anchorWrap.add("group");
        anchorCol.orientation = "column";
        anchorCol.alignChildren = ["left", "top"];
        anchorCol.alignment = ["right", "top"];
        anchorCol.spacing = 2;

        var anchorPanel = anchorCol.add("panel", undefined, "");
        anchorPanel.orientation = "column";
        anchorPanel.alignChildren = ["left", "top"];
        anchorPanel.margins = 6;
        anchorPanel.spacing = 3;

        function addAnchorRow(labels, yPos) {
            var r = anchorPanel.add("group");
            r.orientation = "row";
            r.spacing = 3;
            for (var i = 0; i < labels.length; i++) {
                (function (xPos, yP, lbl) {
                    var btn = r.add("button", undefined, lbl);
                    btn.preferredSize = [24, 20];
                    anchorButtons.push(btn);
                    btn.onClick = function () {
                        var comp = getActiveComp();
                        if (!comp) return;
                        var layers = getSelectedLayers(comp);
                        if (!layers) return;
                        app.beginUndoGroup("Move Anchor");
                        try {
                            for (var li = 0; li < layers.length; li++) {
                                moveAnchorTo(layers[li], comp, xPos, yP);
                            }
                        } catch (e) {
                            alert("Anchor move failed: " + e.toString());
                        }
                        app.endUndoGroup();
                    };
                })(i, yPos, labels[i]);
            }
        }

        addAnchorRow(["┌", "˄", "┐"], 0);
        addAnchorRow(["‹", "◎", "›"], 1);
        addAnchorRow(["└", "˅", "┘"], 2);

        var utilityRowBaseW = 60;
        function setUtilityRowWidth(row, rowW, rowH) {
            if (!row) return;
            row.alignment = ["left", "top"];
            row.minimumSize = [0, rowH];
            row.preferredSize = [rowW, rowH];
            row.maximumSize = [rowW, rowH];
        }

        var camTopRow = camCol.add("group");
        camTopRow.orientation = "row";
        camTopRow.alignChildren = ["left", "center"];
        camTopRow.spacing = 2;
        setUtilityRowWidth(camTopRow, utilityRowBaseW * 2, 22);

        var dfxBtn = camTopRow.add("button", undefined, "⌦");
        dfxBtn.preferredSize = [27, 22];
        dfxBtn.helpTip = "Delete from selected layers using gear options";
        dfxBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            app.beginUndoGroup("Delete By Settings");
            try {
                runDeleteBySettings(comp, toolSettings);
            } catch (e) {
                alert("Delete failed: " + e.toString());
            }
            app.endUndoGroup();
        };

        var gearBtn = camTopRow.add("button", undefined, "⚙");
        gearBtn.preferredSize = [27, 22];
        gearBtn.helpTip = "Open settings (Twixtor + Delete options)";
        gearBtn.onClick = function () {
            showSettingsDialog(toolSettings);
        };

        var camMarkerRow = camCol.add("group");
        camMarkerRow.orientation = "row";
        camMarkerRow.alignChildren = ["left", "center"];
        camMarkerRow.spacing = 2;
        // Marker navigation and layer-IN navigation share one row.
        setUtilityRowWidth(camMarkerRow, utilityRowBaseW * 2, 22);

        var prevMarkBtn = camMarkerRow.add("button", undefined, "◀");
        prevMarkBtn.preferredSize = [28, 22];
        prevMarkBtn.helpTip = "Jump to previous marker (Shift: previous visible layer start)";
        prevMarkBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            if (ScriptUI.environment.keyboardState.shiftKey) {
                var prevLayerStart = findAdjacentVisibleLayerStart(comp, comp.time, false);
                if (prevLayerStart !== null) comp.time = prevLayerStart;
                return;
            }

            var mp = comp.markerProperty;
            if (!mp || mp.numKeys < 1) return;

            var t = comp.time;
            var prevTime = null;
            for (var i = 1; i <= mp.numKeys; i++) {
                var kt = mp.keyTime(i);
                if (kt < t && (prevTime === null || kt > prevTime)) prevTime = kt;
            }
            if (prevTime !== null) comp.time = prevTime;
        };

        var nextMarkBtn = camMarkerRow.add("button", undefined, "▶");
        nextMarkBtn.preferredSize = [28, 22];
        nextMarkBtn.helpTip = "Jump to next marker (Shift: next visible layer start)";
        nextMarkBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            if (ScriptUI.environment.keyboardState.shiftKey) {
                var nextLayerStart = findAdjacentVisibleLayerStart(comp, comp.time, true);
                if (nextLayerStart !== null) comp.time = nextLayerStart;
                return;
            }

            var mp = comp.markerProperty;
            if (!mp || mp.numKeys < 1) return;

            var t = comp.time;
            var nextTime = null;
            for (var i = 1; i <= mp.numKeys; i++) {
                var kt = mp.keyTime(i);
                if (kt > t && (nextTime === null || kt < nextTime)) nextTime = kt;
            }
            if (nextTime !== null) comp.time = nextTime;
        };

        // Dedicated layer IN-point navigation. These buttons do not change
        // the existing marker navigation or its Shift behavior.
        // Keep the layer navigation buttons on the same row as the marker
        // navigation buttons instead of creating a second arrow row.
        var camLayerNavRow = camMarkerRow;

        var prevLayerInBtn = camLayerNavRow.add("button", undefined, "|◀");
        prevLayerInBtn.preferredSize = [28, 22];
        prevLayerInBtn.helpTip = "Click: previous visible layer IN point. Shift+click: previous visible layer OUT point.";
        prevLayerInBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            var useOutPoint = false;
            try { useOutPoint = !!ScriptUI.environment.keyboardState.shiftKey; } catch (eShiftPrev) {}
            var prevLayerEdge = findAdjacentVisibleLayerEdge(comp, comp.time, false, useOutPoint);
            if (prevLayerEdge !== null) {
                comp.time = prevLayerEdge;
                returnFocusToCompViewer(comp);
            }
        };

        var nextLayerInBtn = camLayerNavRow.add("button", undefined, "▶|");
        nextLayerInBtn.preferredSize = [28, 22];
        nextLayerInBtn.helpTip = "Click: next visible layer IN point. Shift+click: next visible layer OUT point.";
        nextLayerInBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            var useOutPoint = false;
            try { useOutPoint = !!ScriptUI.environment.keyboardState.shiftKey; } catch (eShiftNext) {}
            var nextLayerEdge = findAdjacentVisibleLayerEdge(comp, comp.time, true, useOutPoint);
            if (nextLayerEdge !== null) {
                comp.time = nextLayerEdge;
                returnFocusToCompViewer(comp);
            }
        };

        // Move the align/trim/split strip into the camera column as its
        // third row, level with the bottom row of the anchor grid.
        var anchorAlignRow = camCol.add("group");
        anchorAlignRow.orientation = "row";
        anchorAlignRow.alignChildren = ["left", "center"];
        anchorAlignRow.spacing = 0;
        var camAlignRow = anchorAlignRow;

        var alignLeftToMarkerBtn = camAlignRow.add("button", undefined, uiTuning.alignLeftIcon);
        alignLeftToMarkerBtn.preferredSize = [uiTuning.alignBtnW, uiTuning.alignBtnH];
        alignLeftToMarkerBtn.helpTip = "Align selected layer IN point to current marker/playhead time";
        alignLeftToMarkerBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            var layers = getSelectedLayers(comp);
            if (!layers) return;
            app.beginUndoGroup("Align Layer Left Edge To Marker");
            try {
                var moved = alignSelectedLayersEdgeToTime(comp, layers, comp.time, false);
                if (moved === 0) {
                    alert("Left Align: No layers moved (possibly locked or already aligned).");
                }
            } catch (e) {
                alert("Left Align failed: " + e.toString());
            }
            app.endUndoGroup();
            returnFocusToCompViewer(comp);
        };

        var alignRightToMarkerBtn = camAlignRow.add("button", undefined, uiTuning.alignRightIcon);
        alignRightToMarkerBtn.preferredSize = [uiTuning.alignBtnW, uiTuning.alignBtnH];
        alignRightToMarkerBtn.helpTip = "Align selected layer OUT point to current marker/playhead time";
        alignRightToMarkerBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            var layers = getSelectedLayers(comp);
            if (!layers) return;
            app.beginUndoGroup("Align Layer Right Edge To Marker");
            try {
                var moved = alignSelectedLayersEdgeToTime(comp, layers, comp.time, true);
                if (moved === 0) {
                    alert("Right Align: No layers moved (possibly locked or already aligned).");
                }
            } catch (e) {
                alert("Right Align failed: " + e.toString());
            }
            app.endUndoGroup();
            returnFocusToCompViewer(comp);
        };

        function getMarkerTrimTargetLayers(comp) {
            var targets = [];
            if (!comp) return targets;

            var sel = comp.selectedLayers;
            if (sel && sel.length > 0) {
                for (var s = 0; s < sel.length; s++) targets.push(sel[s]);
                return targets;
            }

            for (var li = 1; li <= comp.numLayers; li++) {
                var l = comp.layer(li);
                if (!l) continue;
                try {
                    if (!(l instanceof AVLayer)) continue;
                } catch (eType) {
                    continue;
                }
                try { if (!l.enabled) continue; } catch (eEnabled) {}
                try { if (l.guideLayer) continue; } catch (eGuide) {}
                targets.push(l);
            }
            return targets;
        }

        var markerTrimLeftBtn;
        var markerTrimRightBtn;

        function wireExtendButtons(leftBtn, rightBtn) {
            markerTrimLeftBtn = leftBtn;
            markerTrimRightBtn = rightBtn;

            markerTrimLeftBtn.preferredSize = [28, 22];
            markerTrimLeftBtn.helpTip = "Extend left edge to current playhead. Shift+click: use the exact CTI time.";
            markerTrimLeftBtn.onClick = function () {
                var comp = getActiveComp();
                if (!comp) return;

                var layers = getMarkerTrimTargetLayers(comp);
                if (!layers || layers.length === 0) return;

                app.beginUndoGroup("Extend Left To CTI");
                try {
                    var t = comp.time;
                    var eps = 0.000001;
                    var safeFrame = Math.max(comp.frameDuration || 0, 0.000001);
                    var frameIndex = Math.floor((t + eps) / safeFrame);
                    var frameStart = frameIndex * safeFrame;
                    var useExclusive = false;
                    try { useExclusive = !!ScriptUI.environment.keyboardState.shiftKey; } catch (eShiftLeft) {}
                    var targetIn = useExclusive ? t : frameStart;

                    for (var i = 0; i < layers.length; i++) {
                        var l = layers[i];
                        try { if (l.locked) continue; } catch (eLocked) {}
                        try {
                            // Extend only the left edge while explicitly
                            // preserving the original right edge. This keeps
                            // the layer content anchored instead of allowing
                            // AE to turn the operation into a move.
                            if (targetIn < (l.inPoint - eps)) {
                                var originalOut = l.outPoint;
                                l.inPoint = targetIn;
                                if (Math.abs(l.outPoint - originalOut) > eps) {
                                    l.outPoint = originalOut;
                                }
                            }
                        } catch (eExtendL) {}
                    }
                } catch (e) {
                    alert("Extend Left failed: " + e.toString());
                }
                app.endUndoGroup();
                returnFocusToCompViewer(comp);
            };

            markerTrimRightBtn.preferredSize = [28, 22];
            markerTrimRightBtn.helpTip = "Extend right edge to current playhead. Shift+click: exclusive extend to CTI time.";
            markerTrimRightBtn.onClick = function () {
                var comp = getActiveComp();
                if (!comp) return;

                var layers = getMarkerTrimTargetLayers(comp);
                if (!layers || layers.length === 0) return;

                app.beginUndoGroup("Extend Right To CTI");
                try {
                    var t = comp.time;
                    var eps = 0.000001;
                    var useExclusive = ScriptUI.environment.keyboardState.shiftKey;
                    var safeFrame = Math.max(comp.frameDuration || 0, 0.000001);
                    var frameIndex = Math.floor((t + eps) / safeFrame);
                    var frameEnd = (frameIndex + 1) * safeFrame;
                    var targetOut = useExclusive ? t : frameEnd;

                    for (var i = 0; i < layers.length; i++) {
                        var l = layers[i];
                        try { if (l.locked) continue; } catch (eLocked) {}
                        try {
                            if (targetOut > (l.outPoint + eps)) l.outPoint = targetOut;
                        } catch (eExtendR) {}
                    }
                } catch (e) {
                    alert("Extend Right failed: " + e.toString());
                }
                app.endUndoGroup();
                returnFocusToCompViewer(comp);
            };
        }

        // Place extend buttons in the same row as delete/gear.
        markerTrimLeftBtn = camTopRow.add("button", undefined, "[+");
        markerTrimRightBtn = camTopRow.add("button", undefined, "+]");
        wireExtendButtons(markerTrimLeftBtn, markerTrimRightBtn);

        var trimLeftBtn = anchorAlignRow.add("button", undefined, "[|");
        trimLeftBtn.preferredSize = [32, 22];
        trimLeftBtn.helpTip = "Trim Left";
        trimLeftBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            var layers = getSelectedLayers(comp);
            if (!layers) return;
            app.beginUndoGroup("Trim Left");
            try {
                var t = comp.time;
                var frameDur = Math.max(comp.frameDuration, 0.001);
                var trimCount = 0;

                for (var i = 0; i < layers.length; i++) {
                    var l = layers[i];
                    try {
                        if (trimLayerEdgeAtTime(l, t, true, frameDur)) trimCount++;
                    } catch (eTrimL) {}
                }

                if (trimCount === 0) {
                    debugToast("Trim Left: no change");
                    alert("Trim Left: Nothing changed (check locked layers or identical trim time).");
                } else {
                    debugToast("Trim Left: " + trimCount + " layer(s) trimmed");
                }
            } catch (e) {
                alert("Trim Left failed: " + e.toString());
            }
            app.endUndoGroup();
            returnFocusToCompViewer(comp);
        };

        var splitBtn = anchorAlignRow.add("button", undefined, "✂");
        splitBtn.preferredSize = [32, 22];
        splitBtn.helpTip = "Split at current time. Shift+click: trim active selected layers around the playhead using the frame amount in Settings.";
        splitBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            var layers = getSelectedLayers(comp);
            if (!layers) return;
            var trimAroundPlayhead = ScriptUI.environment.keyboardState.shiftKey;
            app.beginUndoGroup(trimAroundPlayhead ? "Trim Around Playhead" : "Split Layers");
            try {
                var t = comp.time;
                if (trimAroundPlayhead) {
                    var frameDur = Math.max(comp.frameDuration, 0.001);
                    var framesEachSide = Math.max(
                        1,
                        Math.round(toolSettings.playheadTrim.framesEachSide)
                    );
                    var compStart = 0;
                    var compEnd = comp.duration;
                    var targetIn = Math.max(compStart, t - (framesEachSide * frameDur));
                    var targetOut = Math.min(compEnd, t + (framesEachSide * frameDur));
                    var trimCount = 0;

                    for (var i = 0; i < layers.length; i++) {
                        var trimLayer = layers[i];
                        // Do not extend inactive layers or add duration that
                        // was not already present on the selected layer.
                        if (t >= trimLayer.inPoint && t <= trimLayer.outPoint) {
                            var newIn = Math.max(trimLayer.inPoint, targetIn);
                            var newOut = Math.min(trimLayer.outPoint, targetOut);
                            if (newOut - newIn >= frameDur * 0.5) {
                                try {
                                    trimLayer.inPoint = newIn;
                                    trimLayer.outPoint = newOut;
                                    trimCount++;
                                } catch (eTrimAround) {}
                            }
                        }
                    }

                    if (trimCount === 0) {
                        alert("No selected layer could be trimmed around the current time.");
                    }
                } else {
                    var splitCount = 0;

                    for (var j = 0; j < layers.length; j++) {
                        var l = layers[j];
                        // Match AE behavior: split only if the layer is active at current time.
                        if (t > l.inPoint && t < l.outPoint) {
                            try {
                                l.splitLayer(t);
                                splitCount++;
                            } catch (eSplit) {}
                        }
                    }

                    if (splitCount === 0) {
                        alert("No selected layer is active at current time.");
                    }
                }
            } catch (e) {
                alert((trimAroundPlayhead ? "Trim around playhead" : "Split") + " failed: " + e.toString());
            }
            app.endUndoGroup();
            returnFocusToCompViewer(comp);
        };

        var trimRightBtn = anchorAlignRow.add("button", undefined, "|]");
        trimRightBtn.preferredSize = [32, 22];
        trimRightBtn.helpTip = "Trim Right. Shift+click: exclusive trim at CTI.";
        trimRightBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            var layers = getSelectedLayers(comp);
            if (!layers) return;
            app.beginUndoGroup("Trim Right");
            try {
                var t = comp.time;
                var frameDur = Math.max(comp.frameDuration, 0.001);
                var useExclusive = ScriptUI.environment.keyboardState.shiftKey;
                var trimCount = 0;

                for (var i = 0; i < layers.length; i++) {
                    var l = layers[i];
                    try {
                        if (trimLayerEdgeAtTime(l, t, false, frameDur, useExclusive)) trimCount++;
                    } catch (eTrimR) {}
                }

                if (trimCount === 0) {
                    debugToast("Trim Right: no change");
                    alert("Trim Right: Nothing changed (check locked layers or identical trim time).");
                } else {
                    debugToast("Trim Right: " + trimCount + " layer(s) trimmed");
                }

                // Keep CTI on the exact same frame after trimming.
                try { comp.time = t; } catch (eKeepTime) {}
            } catch (e) {
                alert("Trim Right failed: " + e.toString());
            }
            app.endUndoGroup();
            returnFocusToCompViewer(comp);
        };

        function findAdjacentVisibleLayerStart(comp, currentTime, forward) {
            if (!comp) return null;
            var eps = 0.000001;
            var best = null;

            for (var li = 1; li <= comp.numLayers; li++) {
                var l = comp.layer(li);
                if (!l) continue;

                // Treat only visible timeline layers as jump targets.
                try {
                    if (!(l instanceof AVLayer)) continue;
                } catch (eType) {
                    continue;
                }
                try {
                    if (!l.enabled) continue;
                } catch (eEnabled) {}
                try {
                    if (l.guideLayer) continue;
                } catch (eGuide) {}

                var s = l.inPoint;
                if (forward) {
                    if (s > currentTime + eps && (best === null || s < best)) best = s;
                } else {
                    if (s < currentTime - eps && (best === null || s > best)) best = s;
                }
            }
            return best;
        }

        function findAdjacentVisibleLayerEdge(comp, currentTime, forward, useOutPoint) {
            if (!comp) return null;
            var eps = 0.000001;
            var best = null;

            for (var li = 1; li <= comp.numLayers; li++) {
                var l = comp.layer(li);
                if (!l) continue;
                try {
                    if (!(l instanceof AVLayer)) continue;
                    if (!l.enabled) continue;
                    if (l.guideLayer) continue;
                } catch (eVisible) {
                    continue;
                }

                var edge = useOutPoint ? l.outPoint : l.inPoint;
                if (forward) {
                    if (edge > currentTime + eps && (best === null || edge < best)) best = edge;
                } else {
                    if (edge < currentTime - eps && (best === null || edge > best)) best = edge;
                }
            }
            return best;
        }

        function createActionIconButton(parent, fallbackLabel, tip, drawIconFn) {
            var btn = parent.add("button", undefined, fallbackLabel);
            btn.preferredSize = [32, 22];
            btn.helpTip = tip;
            btn._qtHover = false;

            function refreshActionIcon(control) {
                try {
                    if (control && control.parent && control.parent.layout) {
                        control.parent.layout.layout(true);
                    }
                } catch (eLayout) {}
                try {
                    if (control && control.window) control.window.update();
                } catch (eUpdate) {}
            }

            try {
                btn.addEventListener("mouseover", function () {
                    if (!btn._qtHover) {
                        btn._qtHover = true;
                        refreshActionIcon(btn);
                    }
                });
                btn.addEventListener("mouseout", function () {
                    if (btn._qtHover) {
                        btn._qtHover = false;
                        refreshActionIcon(btn);
                    }
                });
            } catch (eEvt) {
                btn.onMouseMove = function () {
                    if (!this._qtHover) {
                        this._qtHover = true;
                        refreshActionIcon(this);
                    }
                };
                btn.onMouseOut = function () {
                    if (this._qtHover) {
                        this._qtHover = false;
                        refreshActionIcon(this);
                    }
                };
            }

            btn.onDraw = function () {
                var g = this.graphics;
                g.drawOSControl();
                try {
                    var w = this.size[0];
                    var h = this.size[1];
                    var isHover = !!this._qtHover;
                    if (isHover) {
                        var hoverBg = g.newBrush(g.BrushType.SOLID_COLOR, [1.0, 0.78, 0.20, 0.14]);
                        g.newPath();
                        g.rectPath(1, 1, Math.max(1, w - 2), Math.max(1, h - 2));
                        g.fillPath(hoverBg);
                    }
                    var stroke = g.newPen(g.PenType.SOLID_COLOR, isHover ? [1.0, 0.86, 0.45, 1] : [0.92, 0.92, 0.92, 1], 1);
                    var fill = g.newBrush(g.BrushType.SOLID_COLOR, isHover ? [1.0, 0.90, 0.60, 1] : [0.92, 0.92, 0.92, 1]);
                    drawIconFn(g, w, h, stroke, fill);
                } catch (eDraw) {}
            };
            return btn;
        }

        function drawIconCamera(g, w, h, stroke, fill) {
            var x = Math.floor((w - 16) / 2);
            var y = Math.floor((h - 10) / 2) + 1;
            g.newPath();
            g.rectPath(x + 4, y - 2, 6, 2);
            g.fillPath(fill);
            g.newPath();
            g.rectPath(x, y, 16, 10);
            g.strokePath(stroke);
            g.newPath();
            g.ellipsePath(x + 9, y + 2, 5, 5);
            g.strokePath(stroke);
        }

        function drawIconCenter(g, w, h, stroke, fill) {
            var cx = Math.floor(w / 2);
            var cy = Math.floor(h / 2);
            g.newPath();
            g.ellipsePath(cx - 6, cy - 6, 12, 12);
            g.strokePath(stroke);
            g.newPath();
            g.moveTo(cx - 8, cy);
            g.lineTo(cx + 8, cy);
            g.moveTo(cx, cy - 8);
            g.lineTo(cx, cy + 8);
            g.strokePath(stroke);
            g.newPath();
            g.ellipsePath(cx - 1.5, cy - 1.5, 3, 3);
            g.fillPath(fill);
        }

        function drawIconDrop(g, w, h, stroke, fill) {
            var cx = Math.floor(w / 2);
            var cy = Math.floor(h / 2);
            g.newPath();
            g.rectPath(cx - 7, cy + 3, 14, 4);
            g.strokePath(stroke);
            g.newPath();
            g.moveTo(cx, cy - 7);
            g.lineTo(cx, cy + 2);
            g.moveTo(cx - 3, cy - 1);
            g.lineTo(cx, cy + 2);
            g.lineTo(cx + 3, cy - 1);
            g.strokePath(stroke);
        }

        function drawIconPaste(g, w, h, stroke, fill) {
            var x = Math.floor((w - 14) / 2);
            var y = Math.floor((h - 14) / 2);
            g.newPath();
            g.rectPath(x + 3, y + 2, 8, 2);
            g.strokePath(stroke);
            g.newPath();
            g.rectPath(x + 2, y + 4, 10, 9);
            g.strokePath(stroke);
            g.newPath();
            g.rectPath(x + 4, y + 7, 6, 1);
            g.fillPath(fill);
            g.newPath();
            g.rectPath(x + 4, y + 9, 5, 1);
            g.fillPath(fill);
        }

        function drawIconDuplicate(g, w, h, stroke, fill) {
            var x = Math.floor((w - 14) / 2);
            var y = Math.floor((h - 10) / 2);
            g.newPath();
            g.rectPath(x + 3, y + 1, 9, 7);
            g.strokePath(stroke);
            g.newPath();
            g.rectPath(x, y + 3, 9, 7);
            g.strokePath(stroke);
            g.newPath();
            g.rectPath(x + 4, y + 4, 3, 2);
            g.fillPath(fill);
        }

        function drawIconMarker(g, w, h, stroke, fill) {
            var cx = Math.floor(w / 2);
            var cy = Math.floor(h / 2);
            g.newPath();
            g.moveTo(cx, cy - 6);
            g.lineTo(cx + 4, cy - 1);
            g.lineTo(cx + 2, cy + 5);
            g.lineTo(cx - 2, cy + 5);
            g.lineTo(cx - 4, cy - 1);
            g.lineTo(cx, cy - 6);
            g.strokePath(stroke);
            g.newPath();
            g.ellipsePath(cx - 1.2, cy - 0.8, 2.4, 2.4);
            g.fillPath(fill);
        }

        function drawIconColorSolid(g, w, h, stroke, fill) {
            var x = Math.floor((w - 14) / 2);
            var y = Math.floor((h - 12) / 2);
            var colorBrush = fill;
            try {
                colorBrush = g.newBrush(g.BrushType.SOLID_COLOR, [
                    currentSolidColor[0],
                    currentSolidColor[1],
                    currentSolidColor[2],
                    1
                ]);
            } catch (eColorBrush) {}
            g.newPath();
            g.rectPath(x, y, 14, 12);
            g.fillPath(colorBrush);
            g.strokePath(stroke);
        }

        function drawIconExport(g, w, h, stroke, fill) {
            var cx = Math.floor(w / 2);
            var cy = Math.floor(h / 2);
            g.newPath();
            g.rectPath(cx - 7, cy - 1, 14, 9);
            g.strokePath(stroke);
            g.newPath();
            g.moveTo(cx, cy - 8);
            g.lineTo(cx, cy + 3);
            g.moveTo(cx - 3, cy - 4);
            g.lineTo(cx, cy - 8);
            g.lineTo(cx + 3, cy - 4);
            g.strokePath(stroke);
        }

        var camBtn = createActionIconButton(actionRow, "CAM", "Add Camera 50mm (Shift: place above selected layer)", drawIconCamera);
        camBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            app.beginUndoGroup("Add Camera 50mm");
            try {
                var ref = getSmartReferenceLayer(comp);
                if (ScriptUI.environment.keyboardState.shiftKey && !ref) {
                    alert("Shift+Camera: Select a layer first.");
                } else {
                    var cam = comp.layers.addCamera("Camera 50mm", [comp.width / 2, comp.height / 2]);
                    if (ref) {
                        applyReferenceTiming(cam, ref);
                    }
                }
            } catch (e) {
                alert("Camera failed: " + e.toString());
            }
            app.endUndoGroup();
        };

        var cntrBtn = createActionIconButton(actionRow, "CTR", "Center layers", drawIconCenter);
        cntrBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            var layers = getSelectedLayers(comp);
            if (!layers) return;
            app.beginUndoGroup("Center Layers");
            try {
                for (var i = 0; i < layers.length; i++) {
                    var tr = layers[i].property("ADBE Transform Group");
                    if (!tr) continue;
                    var pos = tr.property("ADBE Position");
                    if (!pos) continue;
                    var pv = pos.value;
                    if (pv.length > 2) {
                        pos.setValue([comp.width / 2, comp.height / 2, pv[2]]);
                    } else {
                        pos.setValue([comp.width / 2, comp.height / 2]);
                    }
                }
            } catch (e) {
                alert("Center failed: " + e.toString());
            }
            app.endUndoGroup();
        };

        var dropifyBtn = createActionIconButton(actionRow, "DRP", "Apply Dropify preset or add media", drawIconDrop);
        dropifyBtn.onClick = function () {
            if (ScriptUI.environment.keyboardState.shiftKey) {
                openDropifyWindow();
                return;
            }

            if (!dropifyList || !dropifyList.selection) {
                openDropifyWindow();
                return;
            }

            var comp = getActiveComp();
            if (!comp) return;
            var layers = snapshotLayerArray(comp.selectedLayers);

            var selectedFileInfo = getSelectedDropifyFileInfo(true);
            if (!selectedFileInfo) return;
            var selectedExt = getFileExtensionLower(selectedFileInfo.file.name);

            if (selectedExt !== "ffx") {
                if (!layers || layers.length === 0) {
                    alert("Select one or more target layers for media placement, or Shift+DRP to open Dropify.");
                    return;
                }
                addDropifyMediaAtLayerStarts(comp, layers, selectedFileInfo.file, "Dropify Media: " + selectedFileInfo.name);
                return;
            }

            var presetInfo = getSelectedDropifyPresetFileInfo(true);
            if (!presetInfo) {
                return;
            }
            var selectedPresetName = presetInfo.name;
            var presetFile = presetInfo.file;

            if (!layers || layers.length === 0) {
                app.beginUndoGroup("Dropify: " + selectedPresetName);
                try {
                    applyDropifyPresetToPlayheadAdjustment(comp, presetFile, 6);
                } finally {
                    app.endUndoGroup();
                }
                return;
            }

            if (!applyDropifyPresetAtLayerStarts(comp, layers, presetFile, "Apply Dropify: " + selectedPresetName)) {
                return;
            }
        };

        var exportBtn = createActionIconButton(actionRow, "EXP", "Export selected video with FFmpeg", drawIconExport);
        exportBtn.onClick = function () {
            openFFmpegExportWindow();
        };

        var fastPasteBtn = createActionIconButton(actionRow, "CPY", "Fast Paste clipboard image window", drawIconPaste);
        fastPasteBtn.onClick = function () {
            openFastPasteWindow();
        };

        var duplBtn = createActionIconButton(actionRow, "DUP", "Duplicate layers", drawIconDuplicate);
        duplBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            var layers = getSelectedLayers(comp);
            if (!layers) return;
            app.beginUndoGroup("Duplicate Layers");
            try {
                var ordered = [];
                for (var i = 0; i < layers.length; i++) ordered.push(layers[i]);
                ordered.sort(function (a, b) { return b.index - a.index; });
                for (var j = 0; j < ordered.length; j++) {
                    ordered[j].duplicate();
                }
            } catch (e) {
                alert("Duplicate failed: " + e.toString());
            }
            app.endUndoGroup();
        };

        var markBtn = createActionIconButton(actionRow, "MRK", "Add marker at current time (selected layers or comp)", drawIconMarker);
        markBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            app.beginUndoGroup("Add Marker");
            try {
                var layers = comp.selectedLayers;
                addManualMarkersAtCurrentTime(comp, layers);
            } catch (e) {
                alert("Add marker failed: " + e.toString());
            }
            app.endUndoGroup();
        };

        // Unified solid control. Shift copies only the selected layer timing;
        // the new solid always remains composition-sized and centered.
        var colorSolidBtn = createActionIconButton(
            actionRow,
            "COL",
            "Open AE New Solid settings (Shift: match selected layer timing)",
            drawIconColorSolid
        );
        colorSolidBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            var matchSelectedLayer = ScriptUI.environment.keyboardState.shiftKey;
            var ref = matchSelectedLayer ? getSmartReferenceLayer(comp) : null;
            if (matchSelectedLayer && !ref) {
                alert("Shift+Color Solid: Select the layer you want to match first.");
                return;
            }

            app.beginUndoGroup("Create Color Solid");
            try {
                // Use AE's own New Solid dialog so the generated layer is
                // identical to Layer > New > Solid, including source setup.
                var newSolid = createNativeSolidThroughAfterEffects(comp);
                if (newSolid) {
                    normalizeLayerToCompFrame(newSolid, comp);
                    if (matchSelectedLayer) {
                        applyReferenceTiming(newSolid, ref);
                    }

                    try {
                        if (newSolid.source && newSolid.source.mainSource &&
                            newSolid.source.mainSource.color !== undefined) {
                            currentSolidColor = cloneSimpleArray(newSolid.source.mainSource.color);
                        }
                    } catch (eRememberNativeColor) {}
                }
            } catch (eColorSolid) {
                alert("Color solid failed: " + eColorSolid.toString());
            }
            app.endUndoGroup();
            try {
                colorSolidBtn.parent.layout.layout(true);
                if (colorSolidBtn.window) colorSolidBtn.window.update();
            } catch (eRefreshColorSolid) {}
        };

        var wdlWrap = root.add("group");
        wdlWrap.orientation = "column";
        wdlWrap.alignChildren = ["left", "top"];
        wdlWrap.alignment = ["fill", "top"];
        wdlWrap.margins = 3;
        wdlWrap.spacing = 2;

        var wdlTopRow = wdlWrap.add("group");
        wdlTopRow.orientation = "row";
        wdlTopRow.alignChildren = ["left", "center"];
        wdlTopRow.spacing = 3;

        var wdlBtn = wdlTopRow.add("button", undefined, "TRCK");
        wdlBtn.preferredSize = [54, 20];
        wdlBtn.helpTip = "Click: add Drop Shadow + Glow. Shift+Click: add text tracking animation.";

        var wdlInfo = wdlTopRow.add("statictext", undefined, "Shift");
        wdlInfo.helpTip = "Hold Shift when clicking TRCK to apply text tracking";

        var wdlFields = wdlTopRow.add("group");
        wdlFields.orientation = "row";
        wdlFields.alignChildren = ["left", "center"];
        wdlFields.spacing = 4;

        function addWdlField(parent, label, value) {
            var g = parent.add("group");
            g.orientation = "row";
            g.alignChildren = ["left", "center"];
            g.spacing = 2;
            var s = g.add("statictext", undefined, label);
            s.preferredSize = [16, 16];
            s.helpTip = (label === "St:") ? "Start value" : ((label === "En:") ? "End value" : "Frame gap");
            var e = g.add("edittext", undefined, value);
            e.characters = 3;
            e.preferredSize = [34, 18];
            return e;
        }

        var wdlStartEdit = addWdlField(wdlFields, "St:", "10");
        var wdlEndEdit = addWdlField(wdlFields, "En:", "0");
        var wdlGapEdit = addWdlField(wdlFields, "Gp:", "60");
        wdlStartEdit.helpTip = "Tracking Start value";
        wdlEndEdit.helpTip = "Tracking End value";
        wdlGapEdit.helpTip = "Tracking frame gap";

        wdlBtn.onClick = function () {
            var comp = getActiveComp();
            if (!comp) return;
            var layers = getSelectedLayers(comp);
            if (!layers) return;

            var doTracking = ScriptUI.environment.keyboardState.shiftKey;
            app.beginUndoGroup(doTracking ? "TRCK Tracking" : "TRCK Effects");
            try {
                var okCount = 0;
                var skipped = [];

                if (doTracking) {
                    var sVal = parseNumberOrDefault(wdlStartEdit.text, 10);
                    var eVal = parseNumberOrDefault(wdlEndEdit.text, 0);
                    var gVal = parseNumberOrDefault(wdlGapEdit.text, 60);

                    for (var i = 0; i < layers.length; i++) {
                        if (applyTrackingOnTextLayer(comp, layers[i], sVal, eVal, gVal)) okCount++;
                        else skipped.push(layers[i].name);
                    }

                    if (okCount === 0) {
                        // If Shift was held on non-text layers, fall back to effects instead of blocking with alert.
                        okCount = 0;
                        skipped = [];
                        for (var k = 0; k < layers.length; k++) {
                            if (addWdlEffectsToLayer(layers[k])) okCount++;
                            else skipped.push(layers[k].name);
                        }
                        if (okCount === 0) {
                            alert("TRCK: could not add tracking or effects on selected layers.");
                        }
                    } else if (skipped.length > 0) {
                        alert("TRCK Tracking applied to " + okCount + " layer(s).\nSkipped (not text): " + skipped.join(", "));
                    }
                } else {
                    for (var j = 0; j < layers.length; j++) {
                        if (addWdlEffectsToLayer(layers[j])) okCount++;
                        else skipped.push(layers[j].name);
                    }

                    if (okCount === 0) {
                        alert("TRCK Effects: could not add effects on selected layers.");
                    }
                }
            } catch (e) {
                alert("TRCK failed: " + e.toString());
            }
            app.endUndoGroup();
        };

        function applyResponsiveLayout(panelWidth) {
            var w = panelWidth || 340;
            // Keep 4-column layout as long as possible; compact should be a last resort.
            var compact = (w < 250);
            // Stack the editing/anchor sections before they become visually
            // disconnected or begin to clip in a narrow dock.
            var stackUtilityLayout = (w < 340);
            // At the absolute minimum width, put the tracking controls on a
            // second line instead of allowing the final fields to be clipped.
            var veryNarrow = (w < 220);

            function lerp(a, b, t) {
                return a + (b - a) * t;
            }

            function rangeT(minW, maxW, curW) {
                var t = (curW - minW) / Math.max(1, (maxW - minW));
                if (t < 0) t = 0;
                if (t > 1) t = 1;
                return t;
            }

            // 0 = narrow, 1 = wide. Use this to progressively scale controls.
            var sizeT = rangeT(205, 430, w);

            wideGrid.visible = !compact;
            compactGrid.visible = compact;

            if (compact) {
                wideGrid.minimumSize = [0, 0];
                wideGrid.maximumSize = [0, 0];
                wideGrid.preferredSize = [0, 0];

                compactGrid.minimumSize = [0, 0];
                compactGrid.maximumSize = [10000, 10000];
                compactGrid.preferredSize = [-1, -1];
            } else {
                compactGrid.minimumSize = [0, 0];
                compactGrid.maximumSize = [0, 0];
                compactGrid.preferredSize = [0, 0];

                wideGrid.minimumSize = [0, 0];
                wideGrid.maximumSize = [10000, 10000];
                wideGrid.preferredSize = [-1, -1];
            }

            var activeRows = compact ? compactGridRows : wideGridRows;
            var activeButtons = compact ? compactGridButtons : wideGridButtons;

            for (var r = 0; r < activeRows.length; r++) {
                activeRows[r].spacing = 3;
            }

            // Main tool grid uses 4 columns in wide mode and 2 columns in compact mode.
            var gridW = compact
                ? Math.max(58, Math.min(100, Math.floor((w - 30) / 2)))
                : Math.max(50, Math.min(90, Math.floor((w - 34) / 4)));

            for (var i = 0; i < activeButtons.length; i++) {
                activeButtons[i].minimumSize = [gridW, 22];
                activeButtons[i].preferredSize = [gridW, 22];
                activeButtons[i].maximumSize = [gridW, 22];
            }

            // Keep anchor controls compact, but scale smoothly with width.
            var anchorW = Math.round(lerp(22, 28, sizeT));
            for (var a = 0; a < anchorButtons.length; a++) {
                anchorButtons[a].preferredSize = [anchorW, 20];
            }

            // Stack anchor/camera sections when the dock is narrow.
            if (stackUtilityLayout) {
                anchorWrap.orientation = "column";
                anchorWrap.alignChildren = ["left", "top"];
                anchorWrap.spacing = 4;
                anchorSpacer.visible = false;
                anchorSpacer.preferredSize = [0, 0];
                anchorSpacer.maximumSize = [0, 0];
                anchorCol.alignment = ["left", "top"];
            } else {
                anchorWrap.orientation = "row";
                anchorWrap.alignChildren = ["left", "top"];
                anchorWrap.spacing = 4;
                // Keep the anchor grid close to the editing controls instead
                // of pushing it to the far edge of a wide panel.
                anchorSpacer.visible = false;
                anchorSpacer.preferredSize = [0, 0];
                anchorSpacer.maximumSize = [0, 0];
                anchorCol.alignment = ["left", "top"];
            }

            // Contract icon rows first; stack only when absolutely necessary.
            var actionIconW = Math.round(lerp(22, 30, sizeT));
            camBtn.preferredSize = [actionIconW, 22];
            cntrBtn.preferredSize = [actionIconW, 22];
            dropifyBtn.preferredSize = [actionIconW, 22];
            exportBtn.preferredSize = [actionIconW, 22];
            fastPasteBtn.preferredSize = [actionIconW, 22];
            duplBtn.preferredSize = [actionIconW, 22];
            markBtn.preferredSize = [actionIconW, 22];
            colorSolidBtn.preferredSize = [actionIconW, 22];

            // solRow has one child; keeping it as a row avoids a redundant
            // orientation switch while anchorWrap handles responsive stacking.
            solRow.orientation = "row";
            solRow.alignChildren = ["left", "top"];
            actionRow.alignment = ["left", "top"];

            actionRow.spacing = Math.round(lerp(0, 1, sizeT));

            // Keep icon controls small and stable.
            var camToolW = Math.round(lerp(24, 27, sizeT));
            dfxBtn.preferredSize = [camToolW, 22];
            gearBtn.preferredSize = [camToolW, 22];
            markerTrimLeftBtn.preferredSize = [actionIconW, 22];
            markerTrimRightBtn.preferredSize = [actionIconW, 22];
            anchorAlignRow.spacing = Math.round(lerp(0, uiTuning.anchorAlignRowGap, sizeT));

            var alignW = Math.round(lerp(22, uiTuning.alignBtnW, sizeT));
            var markW = Math.round(lerp(22, 28, sizeT));
            var trimW = Math.round(lerp(24, 32, sizeT));
            alignLeftToMarkerBtn.preferredSize = [alignW, 22];
            alignRightToMarkerBtn.preferredSize = [alignW, 22];
            prevMarkBtn.preferredSize = [markW, 22];
            nextMarkBtn.preferredSize = [markW, 22];
            trimLeftBtn.preferredSize = [trimW, 22];
            splitBtn.preferredSize = [trimW, 22];
            trimRightBtn.preferredSize = [trimW, 22];

            var utilityTopRowW = Math.round(lerp(96, 120, sizeT));
            var utilityRowW = Math.round(lerp(52, 60, sizeT));
            setUtilityRowWidth(camTopRow, utilityTopRowW, 22);
            setUtilityRowWidth(camMarkerRow, utilityRowW * 2, 22);

            // Prevent SOL row clipping in compact mode.
            solRow.spacing = Math.round(lerp(3, 6, sizeT));

            // Keep TRCK visually minimal at all widths.
            wdlWrap.margins = Math.round(lerp(2, 3, sizeT));
            wdlWrap.spacing = 2;
            wdlTopRow.spacing = Math.round(lerp(1, 3, sizeT));
            wdlTopRow.orientation = veryNarrow ? "column" : "row";
            wdlFields.orientation = "row";
            wdlFields.spacing = Math.round(lerp(1, 4, sizeT));
            wdlInfo.visible = (w >= 285);
            wdlBtn.preferredSize = [Math.round(lerp(44, 54, sizeT)), 20];
            wdlStartEdit.preferredSize = [Math.round(lerp(22, 30, sizeT)), 18];
            wdlEndEdit.preferredSize = [Math.round(lerp(22, 30, sizeT)), 18];
            wdlGapEdit.preferredSize = [Math.round(lerp(22, 30, sizeT)), 18];

            try {
                buttonGridWrap.layout.layout(true);
                anchorWrap.layout.layout(true);
                wdlWrap.layout.layout(true);
                root.layout.layout(true);
                host.layout.layout(true);
                host.layout.resize();
            } catch (e) {
                debugToast("Responsive layout failed: " + e.toString());
            }
        }

        return {
            root: root,
            applyResponsiveLayout: applyResponsiveLayout
        };
    }


    // Bipin Studio CEP API -------------------------------------------------
    // The original Quick Tools implementation remains above. The ScriptUI
    // panel bootstrap is intentionally replaced by this JSON dispatcher.
    function bsResult(ok, message, data) {
        return { ok: !!ok, message: String(message || ""), data: data || null };
    }

    function bsSelectedLayers() {
        var comp = getActiveComp();
        if (!comp) return null;
        var layers = getSelectedLayers(comp);
        if (!layers) return null;
        return { comp: comp, layers: layers };
    }

    function bsPrecompose(combineAll) {
        var x = bsSelectedLayers(); if (!x) return bsResult(false, "Select one or more layers.");
        app.beginUndoGroup("Bipin Studio — Pre-compose");
        try {
            var layers=x.layers, comp=x.comp, indices=[], i;
            for(i=0;i<layers.length;i++) indices.push(layers[i].index);
            if(combineAll && indices.length>1){
                indices.sort(function(a,b){return a-b;});
                var di=layers[0].inPoint, dout=layers[0].outPoint;
                for(i=1;i<layers.length;i++){di=Math.min(di,layers[i].inPoint);dout=Math.max(dout,layers[i].outPoint);}
                var item=comp.layers.precompose(indices,"Precomp_"+layers.length+"L",true), pl=null;
                for(i=1;i<=comp.numLayers;i++){try{if(comp.layer(i).source===item){pl=comp.layer(i);break;}}catch(_e){}}
                if(pl) normalizePrecompSourceAndBounds(pl,di,dout);
            }else{
                indices.sort(function(a,b){return b-a;});
                for(i=0;i<indices.length;i++){
                    var idx=indices[i], layer=comp.layer(idx), ip=layer.inPoint, op=layer.outPoint, nm=layer.name;
                    var pc=comp.layers.precompose([idx],nm+"_Comp",true), pcl=comp.layer(idx), inner=null;
                    try{inner=pc.layer(1);}catch(_e2){}
                    if(inner) inner.startTime-=ip;
                    pc.duration=Math.max(pc.frameDuration,op-ip); pcl.startTime+=ip;
                }
            }
            return bsResult(true,"Pre-compose complete.");
        } catch(e){ return bsResult(false,"Pre-compose failed: "+e.toString()); }
        finally{app.endUndoGroup();}
    }

    function bsSequence(stackOrder) {
        var x=bsSelectedLayers(); if(!x||x.layers.length<2) return bsResult(false,"Select two or more layers.");
        app.beginUndoGroup("Bipin Studio — Sequence");
        try{
            var a=x.layers.slice(0), i;
            // Normal Sequence and Shift+Sequence use the same timeline order and
            // the same start times. Shift only adds the staircase to the layer
            // stack: first sequenced clip on top, each next clip one row lower.
            a.sort(function(p,q){return p.inPoint-q.inPoint || p.index-q.index;});
            var t=a[0].outPoint;
            for(i=1;i<a.length;i++){a[i].startTime=t-(a[i].inPoint-a[i].startTime);t=a[i].outPoint;}
            if(stackOrder){
                for(i=a.length-1;i>=0;i--){
                    try{a[i].moveToBeginning();}catch(eMove){}
                }
            }
            return bsResult(true,stackOrder?"Layers sequenced in a staircase.":"Layers sequenced.");
        }catch(e){return bsResult(false,"Sequence failed: "+e.toString());}
        finally{app.endUndoGroup();}
    }

    function bsCreate(kind) {
        var comp=getActiveComp(); if(!comp) return bsResult(false,"Select a composition first.");
        app.beginUndoGroup("Bipin Studio — Create "+kind);
        try{
            var ref=getSmartReferenceLayer(comp), l=null;
            if(kind==="null") l=comp.layers.addNull();
            else if(kind==="text") l=comp.layers.addText("Text");
            else if(kind==="adjustment"){
                l=comp.layers.addSolid([.5,.5,.5],"Adjustment",comp.width,comp.height,comp.pixelAspect);
                l.adjustmentLayer=true;
                normalizeLayerToCompFrame(l,comp);
            } else if(kind==="camera"){
                l=comp.layers.addCamera("Camera 50mm",[comp.width/2,comp.height/2]);
            } else if(kind==="solid") {
                l=createNativeSolidThroughAfterEffects(comp);
                if(!l)return bsResult(false,"Solid creation was cancelled.");
                normalizeLayerToCompFrame(l,comp);
            }
            if(l&&ref)applyReferenceTiming(l,ref);
            return bsResult(true,kind.charAt(0).toUpperCase()+kind.slice(1)+" created.");
        }catch(e){return bsResult(false,"Create failed: "+e.toString());}
        finally{app.endUndoGroup();}
    }

    function bsAnchor(h,v){
        var x=bsSelectedLayers(); if(!x) return bsResult(false,"Select one or more layers.");
        app.beginUndoGroup("Bipin Studio — Anchor");
        try{var changed=0;for(var i=0;i<x.layers.length;i++)if(moveAnchorTo(x.layers[i],x.comp,h,v))changed++;return bsResult(changed>0,changed?changed+" anchor point(s) moved to "+String(h)+" "+String(v)+" without moving the artwork.":"No compatible layer anchor points were found.");}
        catch(e){return bsResult(false,"Anchor failed: "+e.toString());}finally{app.endUndoGroup();}
    }

    function bsLayerRect(layer,comp){
        var r={left:0,top:0,width:0,height:0};
        try{r=layer.sourceRectAtTime(comp.time,false);}catch(_e){
            try{r.width=layer.width;r.height=layer.height;}catch(_e2){r.width=100;r.height=100;}
        }
        var tr=layer.property("ADBE Transform Group"), pos=tr.property("ADBE Position").value,
            anc=tr.property("ADBE Anchor Point").value, sc=tr.property("ADBE Scale").value;
        var sx=sc[0]/100, sy=sc[1]/100;
        return {left:pos[0]+(r.left-anc[0])*sx,top:pos[1]+(r.top-anc[1])*sy,
            right:pos[0]+(r.left+r.width-anc[0])*sx,bottom:pos[1]+(r.top+r.height-anc[1])*sy,
            position:pos, prop:tr.property("ADBE Position")};
    }

    function bsAlign(axis){
        var x=bsSelectedLayers(); if(!x) return bsResult(false,"Select one or more layers.");
        app.beginUndoGroup("Bipin Studio — Align");
        try{
            for(var i=0;i<x.layers.length;i++){
                var b=bsLayerRect(x.layers[i],x.comp), p=b.position.slice(0);
                if(axis==="left")p[0]+=0-b.left;
                else if(axis==="hcenter")p[0]+=x.comp.width/2-(b.left+b.right)/2;
                else if(axis==="right")p[0]+=x.comp.width-b.right;
                else if(axis==="top")p[1]+=0-b.top;
                else if(axis==="vcenter")p[1]+=x.comp.height/2-(b.top+b.bottom)/2;
                else if(axis==="bottom")p[1]+=x.comp.height-b.bottom;
                if(b.prop.numKeys>0)b.prop.setValueAtTime(x.comp.time,p);else b.prop.setValue(p);
            }
            return bsResult(true,"Layers aligned.");
        }catch(e){return bsResult(false,"Align failed: "+e.toString());}finally{app.endUndoGroup();}
    }

    function bsFit(cover){
        var x=bsSelectedLayers(); if(!x) return bsResult(false,"Select one or more layers.");
        app.beginUndoGroup("Bipin Studio — Fit");
        try{for(var i=0;i<x.layers.length;i++) cover?fitLayerToCompCover(x.layers[i],x.comp):fitLayerToComp(x.layers[i],x.comp,false);return bsResult(true,cover?"Layers covered composition.":"Layers fitted to composition.");}
        catch(e){return bsResult(false,"Fit failed: "+e.toString());}finally{app.endUndoGroup();}
    }

    function bsEase(){
        var x=bsSelectedLayers(); if(!x) return bsResult(false,"Select layers with keyframes.");
        app.beginUndoGroup("Bipin Studio — Easy Ease");
        try{var n=0;for(var i=0;i<x.layers.length;i++){var p=getEaseTargetPropertiesForLayer(x.layers[i]);for(var j=0;j<p.length;j++)n+=applyEaseToProperty(p[j],33.33,33.33,true);}return bsResult(n>0,n?"Easy Ease applied to "+n+" keyframe(s).":"Select at least two keyframes.");}
        catch(e){return bsResult(false,"Easy Ease failed: "+e.toString());}finally{app.endUndoGroup();}
    }

    function bsStretch(easedOnly){
        var x=bsSelectedLayers(); if(!x) return bsResult(false,"Select layers with keyframes.");
        app.beginUndoGroup("Bipin Studio — Stretch Keys");
        try{var changed=0;
            for(var i=0;i<x.layers.length;i++){var layer=x.layers[i], props=getTargetPropertiesForLayer(layer), times=collectSelectedKeyTimesFromProperties(props), selected=times.length>=2, a=0,b=0;
                if(selected){times.sort(function(q,w){return q-w;});a=times[0];b=times[times.length-1];}
                for(var j=0;j<props.length;j++){var o=selected?{selectedOnly:false,mapFromStart:a,mapFromEnd:b,rangeStart:a,rangeEnd:b}:{selectedOnly:false,visibleOnly:true};
                    if(easedOnly){var idx=selected?collectEasedKeyIndices(props[j],a,b):collectEasedKeyIndices(props[j]);if(!idx||!idx.length)continue;
                        if(!selected){var vis=[],vi;for(vi=0;vi<idx.length;vi++){var tkv=0;try{tkv=props[j].keyTime(idx[vi]);}catch(eKv2){continue;}if(tkv>=layer.inPoint-1e-6&&tkv<=layer.outPoint+1e-6)vis.push(idx[vi]);}if(vis.length<2)continue;idx=vis;}
                        o.includeKeyIndices=idx;}
                    if(stretchPropertyKeysToLayerBounds(layer,props[j],o))changed++;
                }}
            return bsResult(changed>0,changed?"Stretched "+changed+" propert"+(changed===1?"y":"ies")+".":"No eligible keyframes found.");
        }catch(e){return bsResult(false,"Stretch failed: "+e.toString());}finally{app.endUndoGroup();}
    }

    function bsTemporalProps(){
        var out=[], comp=app.project&&app.project.activeItem;
        if(!comp||!(comp instanceof CompItem))return out;
        var layers=comp.selectedLayers||[];
        for(var i=0;i<layers.length;i++){
            var p=layers[i].selectedProperties||[];
            for(var j=0;j<p.length;j++) if(p[j]&&p[j].propertyType===PropertyType.PROPERTY&&p[j].numKeys>=2) pushUniqueProperty(out,p[j]);
            if(!p.length){var q=getTargetPropertiesForLayer(layers[i]);for(j=0;j<q.length;j++)if(q[j].numKeys>=2)pushUniqueProperty(out,q[j]);}
        }
        return out;
    }

    function bsSelectedPair(prop){
        var k=prop.selectedKeys||[];
        if(k.length>=2){k.sort(function(a,b){return a-b;});return [k[0],k[1]];}
        if(prop.numKeys>=2)return [1,2];
        return null;
    }

    function bsApplyBezier(c){
        var props=bsTemporalProps(); if(!props.length)return bsResult(false,"Select two keyframes on an animated property.");
        var x1=Math.max(.001,Math.min(.999,Number(c[0]))), y1=Number(c[1]), x2=Math.max(.001,Math.min(.999,Number(c[2]))), y2=Number(c[3]);
        app.beginUndoGroup("Bipin Studio — Apply Curve");
        try{var applied=0;
            for(var i=0;i<props.length;i++){
                var p=props[i], pair=bsSelectedPair(p); if(!pair)continue;
                var k0=pair[0],k1=pair[1],dt=p.keyTime(k1)-p.keyTime(k0);if(dt<=0)continue;
                var v0=p.keyValue(k0),v1=p.keyValue(k1),dim=getTemporalEaseDimension(p),in0=p.keyInTemporalEase(k0),out0=p.keyOutTemporalEase(k0),in1=p.keyInTemporalEase(k1),out1=p.keyOutTemporalEase(k1),newOut=[],newIn=[];
                for(var d=0;d<dim;d++){
                    var a=(v0 instanceof Array)?Number(v0[Math.min(d,v0.length-1)]):Number(v0), b=(v1 instanceof Array)?Number(v1[Math.min(d,v1.length-1)]):Number(v1), dv=b-a;
                    var s0=(Math.abs(dv)<1e-8)?0:(dv/dt)*(y1/x1), s1=(Math.abs(dv)<1e-8)?0:(dv/dt)*((1-y2)/(1-x2));
                    newOut.push(new KeyframeEase(s0,Math.max(.1,Math.min(100,x1*100))));
                    newIn.push(new KeyframeEase(s1,Math.max(.1,Math.min(100,(1-x2)*100))));
                }
                p.setInterpolationTypeAtKey(k0,KeyframeInterpolationType.BEZIER,KeyframeInterpolationType.BEZIER);
                p.setInterpolationTypeAtKey(k1,KeyframeInterpolationType.BEZIER,KeyframeInterpolationType.BEZIER);
                p.setTemporalEaseAtKey(k0,in0,newOut); p.setTemporalEaseAtKey(k1,newIn,out1); applied++;
            }
            return bsResult(applied>0,applied?"Curve applied to "+applied+" propert"+(applied===1?"y":"ies")+".":"No keyframe pair could be changed.");
        }catch(e){return bsResult(false,"Curve apply failed: "+e.toString());}finally{app.endUndoGroup();}
    }

    function bsReadBezier(){
        try{var props=bsTemporalProps();if(!props.length)return bsResult(false,"Select two keyframes.");var p=props[0],pair=bsSelectedPair(p);if(!pair)return bsResult(false,"Select two keyframes.");
            var k0=pair[0],k1=pair[1],o=p.keyOutTemporalEase(k0)[0],inn=p.keyInTemporalEase(k1)[0],dt=p.keyTime(k1)-p.keyTime(k0),v0=p.keyValue(k0),v1=p.keyValue(k1),a=(v0 instanceof Array)?v0[0]:v0,b=(v1 instanceof Array)?v1[0]:v1,dv=b-a;
            var x1=o.influence/100,x2=1-inn.influence/100,y1=Math.abs(dv)<1e-8?0:o.speed*x1*dt/dv,y2=Math.abs(dv)<1e-8?1:1-inn.speed*(1-x2)*dt/dv;
            return bsResult(true,"Curve read.",{curve:[x1,y1,x2,y2]});
        }catch(e){return bsResult(false,"Read curve failed: "+e.toString());}
    }

    function bsTrim(side){
        var x=bsSelectedLayers();if(!x)return bsResult(false,"Select one or more layers.");
        var t=x.comp.time,eps=0.000001;
        app.beginUndoGroup("Bipin Studio — Trim "+(side==="left"?"Left":"Right"));
        try{
            var changed=0,locked=0,skipped=0;
            for(var i=0;i<x.layers.length;i++){
                var l=x.layers[i],isLocked=false;try{isLocked=!!l.locked;}catch(_eLocked){}if(isLocked){locked++;continue;}
                try{
                    var originalIn=l.inPoint,originalOut=l.outPoint,originalStart=l.startTime;
                    if(side==="left"){
                        // Shrink only the left edge. Preserve startTime and the
                        // opposite edge so text, shape, and AV layers cannot
                        // be converted into a layer move by the host.
                        if(t>(originalIn+eps)&&t<(originalOut-eps)){
                            l.inPoint=t;
                            if(Math.abs(l.startTime-originalStart)>eps)l.startTime=originalStart;
                            if(Math.abs(l.outPoint-originalOut)>eps)l.outPoint=originalOut;
                            if(l.inPoint>(originalIn+eps))changed++;else skipped++;
                        }else skipped++;
                    }else{
                        // Mirror the same anchored behavior on the right edge.
                        if(t<(originalOut-eps)&&t>(originalIn+eps)){
                            l.outPoint=t;
                            if(Math.abs(l.startTime-originalStart)>eps)l.startTime=originalStart;
                            if(Math.abs(l.inPoint-originalIn)>eps)l.inPoint=originalIn;
                            if(l.outPoint<(originalOut-eps))changed++;else skipped++;
                        }else skipped++;
                    }
                }catch(_eLayer){skipped++;}
            }
            var label=side==="left"?"left":"right",message=changed?"Trimmed the "+label+" edge of "+changed+" layer(s) without moving them.":"The playhead must be inside the selected layer to trim its "+label+" edge.";
            if(locked)message+=" "+locked+" locked layer(s) skipped.";
            return bsResult(changed>0,message,{changed:changed,locked:locked,skipped:skipped});
        }catch(e){return bsResult(false,"Trim failed: "+e.toString());}finally{app.endUndoGroup();}
    }
    function bsSplit(){var x=bsSelectedLayers();if(!x)return bsResult(false,"Select one or more layers.");app.beginUndoGroup("Bipin Studio - Split");try{var t=x.comp.time,fd=x.comp.frameDuration,ok=0,skip=0;for(var i=0;i<x.layers.length;i++){var l=x.layers[i],inP=0,outP=0;try{inP=l.inPoint;outP=l.outPoint;}catch(eB){skip++;continue;}if(t<=inP+fd*0.01||t>=outP-fd*0.01){skip++;continue;}l.splitLayer(t);ok++;}if(!ok)return bsResult(false,"The playhead must be inside the selected layer(s) to split - right now it is at the edge or outside.");return bsResult(true,"Split "+ok+" layer(s)."+(skip?(" Skipped "+skip+" at the edge."):""));}catch(e){return bsResult(false,"Split failed: "+e.toString());}finally{app.endUndoGroup();}}
    function bsDuplicate(){var x=bsSelectedLayers();if(!x)return bsResult(false,"Select one or more layers.");app.beginUndoGroup("Bipin Studio — Duplicate");try{for(var i=0;i<x.layers.length;i++)x.layers[i].duplicate();return bsResult(true,"Layers duplicated.");}catch(e){return bsResult(false,"Duplicate failed: "+e.toString());}finally{app.endUndoGroup();}}
    function bsMarker(layerMode){var comp=getActiveComp();if(!comp)return bsResult(false,"Select a composition.");try{var mp=comp.markerProperty;if(layerMode||!mp){addManualMarkersAtCurrentTime(comp,comp.selectedLayers||[]);return bsResult(true,"Layer marker added.");}app.beginUndoGroup("Bipin Studio - Marker");mp.setValueAtTime(comp.time,new MarkerValue("Marker"));app.endUndoGroup();return bsResult(true,"Composition marker added.");}catch(e){return bsResult(false,"Marker failed: "+e.toString());}}

    function bsFitToPlayhead(payload){
        var comp=getActiveComp();
        if(!comp)return bsResult(false,"Select a composition.");
        var layers=getSelectedLayers(comp);
        if(!layers||!layers.length)return bsResult(false,"Select one or more layers.");
        var fit=(payload&&payload.fit)||{};
        var f=Math.max(0,Math.min(0.9,(Number(fit.normalPct)||40)/100));
        var smooth=fit.smooth||"pixel";
        var snap=fit.snap!==false;
        var p=comp.time;
        app.beginUndoGroup("Bipin Studio - Fit to Playhead");
        var ok=0,fails=[],modes={};
        try{
            for(var i=0;i<layers.length;i++){
                var r=fitLayerToPlayhead(comp,layers[i],p,f,smooth,snap);
                if(r.ok){ok++;modes[r.mode||"fit"]=(modes[r.mode||"fit"]||0)+1;}else fails.push(layers[i].name+": "+r.reason);
            }
        }finally{app.endUndoGroup();}
        if(!ok)return bsResult(false,fails.length?fails[0]:"Nothing to fit.");
        var mt=[];for(var mk in modes)mt.push(mk+" x"+modes[mk]);
        return bsResult(true,"Fitted "+ok+" layer(s) to the playhead ("+mt.join(", ")+")."+(fails.length?(" Skipped "+fails.length+"."):""));
    }

    function fitLayerToPlayhead(comp,layer,p,f,smooth,snap){
        var fd=comp.frameDuration;
        var t0=layer.inPoint,T=p-t0;
        if(T<=fd*0.5)return{ok:false,reason:"playhead is at or before the in-point"};
        var out0=layer.outPoint;
        var stretchPct=100;try{stretchPct=Number(layer.stretch)||100;}catch(e0){}
        if(stretchPct<=0)stretchPct=100;
        var curDur=out0-t0;
        if(curDur<=0)return{ok:false,reason:"no duration"};
        var S=curDur*100/stretchPct;
        var r=S/T;
        try{layer.outPoint=p;}catch(eOP0){}
        if(smooth==="twixtor"&&r<0.999){
            var feasT=(r-0.525)/0.475;var linearT=feasT<=0;
            var fEffT=linearT?0:Math.min(f,feasT);
            var sT=linearT?r:(2*(r-fEffT)/(1-fEffT)-1);if(!linearT&&sT<0.05)sT=0.05;
            var tw=getOrAddTwixtorEffect(layer);
            if(tw){
                var sp=findPropertyByNameTokens(tw,["speed"]);
                if(sp){
                    try{clearAllKeys(sp);}catch(e3){}
                    var N=8,k;
                    for(k=0;k<=N;k++){
                        var u=k/N,spd;
                        if(linearT)spd=r;
                        else if(u<=fEffT)spd=1;
                        else{var v=(u-fEffT)/(1-fEffT);spd=1-(1-sT)*(v*v*(3-2*v));}
                        try{sp.setValueAtTime(t0+u*T,spd*100);}catch(e4){}
                    }
                    if(sp.numKeys>0){
                        try{for(k=1;k<=sp.numKeys;k++)sp.setInterpolationTypeAtKey(k,KeyframeInterpolationType.LINEAR,KeyframeInterpolationType.LINEAR);}catch(e5){}
                        if(snap){try{layer.outPoint=p;}catch(eS2){}}
                        return{ok:true,mode:"twixtor"};
                    }
                }
            }
            smooth="pixel";
        }
        var rampOK=false,weEnabled=false;
        try{
            if(layer.canSetTimeRemapEnabled!==false){
                if(!layer.timeRemapEnabled){layer.timeRemapEnabled=true;weEnabled=true;}
                var remap=layer.property("ADBE Time Remapping");
                if(remap){
                    try{remap.expression="";}catch(eX){}
                    var A0=Number(remap.valueAtTime(t0,false));
                    var A1=Number(remap.valueAtTime(out0,false));
                    if(!isFinite(A0))A0=0;
                    if(!isFinite(A1))A1=A0+S;
                    var srcMax=1e9;try{if(layer.source&&layer.source.duration)srcMax=layer.source.duration;}catch(eSm){}
                    if(A0<0)A0=0;
                    if(A1>srcMax)A1=srcMax;
                    var span=A1-A0;
                    if(span>fd*0.5){
                        var rw=span/T;
                        var feas=(rw-0.525)/0.475;var linear=rw>=0.999||feas<=0;
                        var fE=linear?0:Math.min(f,feas);
                        var sR=linear?1:(2*(rw-fE)/(1-fE)-1);if(!linear&&sR<0.05)sR=0.05;
                        var kt=[],kv=[],raw=[],k2,u2,pos,v2;
                        for(k2=0;k2<=8;k2++){
                            u2=k2/8;
                            if(linear)pos=u2;
                            else if(u2<=fE)pos=u2;
                            else{v2=(u2-fE)/(1-fE);pos=fE+(1-fE)*(v2-(1-sR)*(v2*v2*v2-v2*v2*v2*v2/2));}
                            raw.push(pos);kt.push(t0+u2*T);
                        }
                        var P1=raw[raw.length-1];if(!(P1>1e-6)){P1=1;}
                        for(k2=0;k2<=8;k2++){kv.push(A0+span*(raw[k2]/P1));}
                        try{remap.setValuesAtTimes(kt,kv);}catch(eB1){}
                        if(remap.numKeys<2){for(k2=0;k2<kt.length;k2++){try{remap.setValueAtTime(kt[k2],kv[k2]);}catch(e8){}}}
                        var hits=0,kq;
                        for(k2=remap.numKeys;k2>=1;k2--){
                            var ktv=0;try{ktv=Number(remap.keyTime(k2))||0;}catch(eKt){continue;}
                            var mine=false;
                            for(kq=0;kq<kt.length;kq++){if(Math.abs(ktv-kt[kq])<1e-4){mine=true;break;}}
                            if(mine)hits++;
                            else if(remap.numKeys>2){try{remap.removeKey(k2);}catch(eRk){}}
                        }
                        if(hits>=3){
                            try{for(k2=1;k2<=remap.numKeys;k2++)remap.setInterpolationTypeAtKey(k2,KeyframeInterpolationType.LINEAR,KeyframeInterpolationType.LINEAR);}catch(e9){}
                            rampOK=true;
                        }
                    }
                }
            }
        }catch(eRamp){}
        if(!rampOK){
            if(weEnabled){try{layer.timeRemapEnabled=false;}catch(eOff){}}
            try{layer.stretch=100/r;}catch(eFB){}
        }
        if(smooth==="pixel"){
            try{layer.frameBlending=true;}catch(eA){}
            try{layer.frameBlendingType=FrameBlendingType.PIXEL_MOTION;}catch(eB){}
            try{comp.frameBlending=true;}catch(eC){}
        }
        if(snap){try{layer.outPoint=p;}catch(eF){}}
        return{ok:true,mode:rampOK?"remap":"uniform"};
    }

    function bsCenter(){var x=bsSelectedLayers();if(!x)return bsResult(false,"Select one or more layers.");app.beginUndoGroup("Bipin Studio - Center");try{for(var i=0;i<x.layers.length;i++){var p=x.layers[i].property("ADBE Transform Group").property("ADBE Position"),v=p.value,nv=v.length>2?[x.comp.width/2,x.comp.height/2,v[2]]:[x.comp.width/2,x.comp.height/2];if(p.numKeys>0)p.setValueAtTime(x.comp.time,nv);else p.setValue(nv);}return bsResult(true,"Layers centered.");}catch(e){return bsResult(false,"Center failed: "+e.toString());}finally{app.endUndoGroup();}}
    function bsCleanup(){var c=getActiveComp();if(!c)return bsResult(false,"Select a composition.");app.beginUndoGroup("Bipin Studio — Cleanup");try{runDeleteBySettings(c,toolSettings);return bsResult(true,"Cleanup complete.");}catch(e){return bsResult(false,"Cleanup failed: "+e.toString());}finally{app.endUndoGroup();}}
    function bsTracking(doTracking,p){var x=bsSelectedLayers();if(!x)return bsResult(false,"Select one or more layers.");app.beginUndoGroup("Bipin Studio — Tracking & Effects");try{var n=0,i;if(doTracking){for(i=0;i<x.layers.length;i++)if(applyTrackingOnTextLayer(x.comp,x.layers[i],Number(p.start===undefined||p.start===null?10:p.start),Number(p.end===undefined||p.end===null?0:p.end),Number(p.gap===undefined||p.gap===null?60:p.gap)))n++;}else{for(i=0;i<x.layers.length;i++)if(addWdlEffectsToLayer(x.layers[i]))n++;}return bsResult(n>0,n+(doTracking?" text layer(s) tracked.":" layer(s) styled."));}catch(e){return bsResult(false,"Tracking failed: "+e.toString());}finally{app.endUndoGroup();}}
    function bsNav(kind,next,useOut){var c=getActiveComp();if(!c)return bsResult(false,"Select a composition.");try{var t=c.time,best=null,i,v;if(kind==="marker"){var mp=c.markerProperty;for(i=1;mp&&i<=mp.numKeys;i++){v=mp.keyTime(i);if((next&&v>t)||(!next&&v<t)){if(best===null||(next?v<best:v>best))best=v;}}}else{for(i=1;i<=c.numLayers;i++){var l=c.layer(i);try{if(!l.enabled||l.guideLayer)continue;}catch(_e){}v=useOut?l.outPoint:l.inPoint;if((next&&v>t)||(!next&&v<t)){if(best===null||(next?v<best:v>best))best=v;}}}if(best!==null){c.time=best;return bsResult(true,"Playhead moved.");}return bsResult(false,"No adjacent point found.");}catch(e){return bsResult(false,"Navigation failed: "+e.toString());}}
    function bsAlignEdge(right){var x=bsSelectedLayers();if(!x)return bsResult(false,"Select one or more layers.");app.beginUndoGroup("Bipin Studio — Align to Playhead");try{var n=alignSelectedLayersEdgeToTime(x.comp,x.layers,x.comp.time,!!right);return bsResult(n>0,n+" layer(s) aligned to the playhead.");}catch(e){return bsResult(false,"Playhead align failed: "+e.toString());}finally{app.endUndoGroup();}}
    function bsExtend(right,exact){
        var comp=getActiveComp();if(!comp)return bsResult(false,"Select an active composition.");
        var layers=snapshotLayerArray(comp.selectedLayers);if(!layers||!layers.length)return bsResult(false,"Select one or more layers to extend.");
        var fd=Math.max(comp.frameDuration||0,0.000001),t=comp.time,eps=0.000001,frameIndex=Math.floor((t+eps)/fd),target=exact?t:(right?(frameIndex+1)*fd:frameIndex*fd);
        target=Math.max(0,Math.min(comp.duration,target));
        app.beginUndoGroup(right?"Bipin Studio — Extend Right":"Bipin Studio — Extend Left");
        try{
            var changed=0,locked=0,failed=0;
            for(var i=0;i<layers.length;i++){
                var l=layers[i],isLocked=false;try{isLocked=!!l.locked;}catch(_eLocked){}if(isLocked){locked++;continue;}
                try{
                    var originalIn=l.inPoint,originalOut=l.outPoint,originalStart=l.startTime;
                    if(right&&target>(originalOut+eps)){
                        // Reveal content trimmed from the right edge. Keep the
                        // left edge and startTime anchored so this never turns
                        // into a layer move.
                        l.outPoint=target;
                        if(Math.abs(l.inPoint-originalIn)>eps)l.inPoint=originalIn;
                        if(Math.abs(l.startTime-originalStart)>eps)l.startTime=originalStart;
                        if(l.outPoint>(originalOut+eps))changed++;else failed++;
                    }else if(!right&&target<(originalIn-eps)){
                        // Mirror the proven legacy left-edge behavior and
                        // explicitly preserve the opposite edge.
                        l.inPoint=target;
                        if(Math.abs(l.outPoint-originalOut)>eps)l.outPoint=originalOut;
                        if(l.inPoint<(originalIn-eps))changed++;else failed++;
                    }
                }catch(_eLayer){failed++;}
            }
            var side=right?"right":"left",message=changed?"Extended the "+side+" edge of "+changed+" layer(s) to the playhead.":"No "+side+" edges needed extending.";
            if(locked)message+=" "+locked+" locked layer(s) skipped.";if(failed)message+=" "+failed+" layer(s) could not be extended beyond their available range.";
            return bsResult(changed>0,message,{changed:changed,locked:locked,failed:failed,target:target});
        }catch(e){return bsResult(false,"Extend "+(right?"Right":"Left")+" failed: "+e.toString());}finally{app.endUndoGroup();}
    }

    function bsDiagnosticReport(kind){
        try{
            if(kind==="plugins"){
                var comp=app.project&&app.project.activeItem;
                if(!comp||!(comp instanceof CompItem))return bsResult(false,"Select an active composition first.");
                var pluginReport=getPluginCompatibilityReport(comp);
                return bsResult(true,"Plugin scan complete.",{
                    kind:"plugins",
                    title:"Plugin Compatibility",
                    output:formatPluginCompatibilityReport(comp,pluginReport)
                });
            }
            if(kind==="ffmpeg"){
                var ffmpegReport=getFFmpegDiagnosticReport();
                return bsResult(true,"FFmpeg scan complete.",{
                    kind:"ffmpeg",
                    title:"FFmpeg Diagnostics",
                    output:formatFFmpegDiagnosticReport(ffmpegReport)
                });
            }
            return bsResult(false,"Unknown diagnostic: "+kind);
        }catch(e){return bsResult(false,"Diagnostic failed: "+e.toString());}
    }

    function bsToolSettingsGet(useDefaults){
        return bsResult(true,useDefaults?"Defaults loaded.":"Tool settings loaded.",{
            settings:useDefaults?createDefaultSettings():toolSettings
        });
    }

    function bsToolSettingsSave(p){
        var incoming=p&&p.settings?p.settings:p;
        if(!incoming)return bsResult(false,"No settings were supplied.");
        try{
            var current=toolSettings||createDefaultSettings();
            var tw=incoming.twixtor||{},trim=incoming.playheadTrim||{},del=incoming.deleteOptions||{};
            if(incoming.twixtor){
            current.twixtor.frameRate=parseNumberOrDefault(tw.frameRate,current.twixtor.frameRate);
            current.twixtor.enableCustomKeyframeAnimation=!!tw.enableCustomKeyframeAnimation;
            current.twixtor.speedPercent=parseNumberOrDefault(tw.speedPercent,current.twixtor.speedPercent);
            current.twixtor.addKeyframesAtStart=!!tw.addKeyframesAtStart;
            current.twixtor.addKeyframesAtEnd=!!tw.addKeyframesAtEnd;
            current.twixtor.key14=parseNumberOrDefault(tw.key14,current.twixtor.key14);
            current.twixtor.key23=parseNumberOrDefault(tw.key23,current.twixtor.key23);
            current.twixtor.frameGap=Math.max(1,Math.round(parseNumberOrDefault(tw.frameGap,current.twixtor.frameGap)));
            current.twixtor.motionEstimator=Math.max(1,Math.min(4,Math.round(parseNumberOrDefault(tw.motionEstimator,current.twixtor.motionEstimator))));
            }
            if(incoming.playheadTrim){current.playheadTrim.framesEachSide=Math.max(1,Math.round(parseNumberOrDefault(trim.framesEachSide,current.playheadTrim.framesEachSide)));}
            if(incoming.deleteOptions){
            current.deleteOptions.deleteMode=del.deleteMode==="Keys + Reset Values"?"Keys + Reset Values":"Keys Only";
            var flags=["position","scale","rotation","opacity","anchorPoint","effects","expression","parenting","trackMatte","timeRemap","motionTrackers","textAnimators","trackingAmount"];
            for(var i=0;i<flags.length;i++)current.deleteOptions[flags[i]]=!!del[flags[i]];
            }
            toolSettings=current;
            return bsResult(true,"Tool settings saved.",{settings:toolSettings});
        }catch(e){return bsResult(false,"Could not save tool settings: "+e.toString());}
    }

    function bsGeminiSettingsGet(){
        var savedModel=trimString(qtGeminiReadSetting("model","gemini-3.8-flash"));
        if(!savedModel||savedModel==="gemini-2.5-flash"){
            savedModel="gemini-3.8-flash";
            qtGeminiSaveSetting("model",savedModel);
        }
        return bsResult(true,"Gemini settings ready.",{
            model:savedModel,
            hasSavedKey:!!trimString(qtGeminiReadSetting("apiKey",""))
        });
    }
    function bsGeminiSettingsSave(p){
        var model=trimString(p.model||"gemini-3.8-flash"),key=trimString(p.apiKey||""),existing=trimString(qtGeminiReadSetting("apiKey",""));
        if(!qtGeminiSaveSetting("model",model))return bsResult(false,"Could not save the Gemini model setting.");
        if(p.saveKey){
            if(key&&!qtGeminiSaveSetting("apiKey",key))return bsResult(false,"Could not save the Gemini API key.");
            if(!key&&!existing)return bsResult(false,"Enter an API key before enabling local storage.");
        }else{
            if(!qtGeminiSaveSetting("apiKey",""))return bsResult(false,"Could not clear the saved Gemini API key.");
        }
        var saved=trimString(qtGeminiReadSetting("apiKey",""));
        if(p.saveKey&&key&&saved!==key)return bsResult(false,"The Gemini API key could not be verified after saving.");
        return bsResult(true,p.saveKey?"Gemini API key saved locally.":"Gemini settings saved.",{model:model,hasSavedKey:!!saved});
    }
    function bsGeminiRequest(p){
        var mode=String(p.mode||"code").toLowerCase();
        var comp=app.project&&app.project.activeItem;
        if(!comp||!(comp instanceof CompItem)){
            comp=null;
            if(mode!=="ask")return bsResult(false,"Select an active composition first.");
        }
        var key=trimString(p.apiKey||qtGeminiReadSetting("apiKey",""));
        if(!key)return bsResult(false,"Add a Gemini API key in API settings.");
        var model=trimString(p.model||qtGeminiReadSetting("model","gemini-3.8-flash"));
        var prompt=trimString(p.prompt||"");
        if(!prompt)return bsResult(false,"Describe what you want Gemini to do.");
        try{
            var context=comp?qtGeminiBuildContext(comp):"No active composition. Answer the general After Effects question without inventing project details.";
            var response=qtGeminiCallApi(key,model,prompt,context,mode);
            if(model==="gemini-2.5-flash"&&(response.indexOf("no longer available to new users")>=0||response.indexOf("gemini-3.8-flash")>=0)){
                model="gemini-3.8-flash";
                qtGeminiSaveSetting("model",model);
                response=qtGeminiCallApi(key,model,prompt,context,mode);
            }
            if(mode==="ask"){
                return bsResult(true,"Guidance ready.",{output:qtGeminiExtractResponseText(response),plan:null});
            }
            var plan=qtGeminiParsePlan(response);
            return bsResult(true,"Plan ready. Review it before applying.",{output:qtGeminiPlanSummary(plan),plan:plan});
        }catch(e){return bsResult(false,"Gemini request failed: "+e.toString());}
    }
    function bsGeminiApply(p){
        var comp=getActiveComp();if(!comp)return bsResult(false,"Select an active composition first.");
        if(!p.plan||!p.plan.actions)return bsResult(false,"Generate an action plan first.");
        try{var logs=qtGeminiApplyPlan(comp,p.plan);return bsResult(true,"Gemini plan applied.",{output:logs.join("\n")});}
        catch(e){return bsResult(false,"Gemini apply failed: "+e.toString());}
    }

    function bsAIContext(){
        var comp=app.project&&app.project.activeItem;
        if(!comp||!(comp instanceof CompItem))return bsResult(true,"No active composition.",{output:"No active composition. Give general guidance and do not invent project details."});
        try{
            var lines=[],selected=snapshotLayerArray(comp.selectedLayers),i,l,tr,effects,names,p;
            lines.push("Composition: "+comp.name+" | "+comp.width+"x"+comp.height+" | fps="+comp.frameRate+" | duration="+comp.duration+" | time="+comp.time);
            lines.push("Selected layers: "+selected.length+" of "+comp.numLayers);
            for(i=0;i<selected.length&&i<12;i++){
                l=selected[i];
                lines.push("- ["+l.index+"] "+l.name+" | in="+l.inPoint+" out="+l.outPoint+" | 3D="+(l.threeDLayer?"yes":"no"));
                try{
                    tr=l.property("ADBE Transform Group");
                    lines.push("  Position="+qtGeminiValueText(tr.property("ADBE Position").value)+" Scale="+qtGeminiValueText(tr.property("ADBE Scale").value)+" Rotation="+qtGeminiValueText(tr.property("ADBE Rotate Z").value)+" Opacity="+qtGeminiValueText(tr.property("ADBE Opacity").value));
                }catch(eAITransform){}
                try{
                    effects=l.property("ADBE Effect Parade");names=[];
                    for(p=1;effects&&p<=effects.numProperties&&p<=12;p++)names.push(effects.property(p).name);
                    if(names.length)lines.push("  Effects="+names.join(", "));
                }catch(eAIEffects){}
                try{
                    var selectedProps=l.selectedProperties,propNames=[],sp,sv;
                    for(p=0;selectedProps&&p<selectedProps.length&&p<16;p++){
                        sp=selectedProps[p];
                        try{sv=qtGeminiValueText(bsValueAt(sp,comp.time));}catch(eAIPropValue){sv="unavailable";}
                        propNames.push(sp.name+" ["+sp.matchName+"] value="+sv+" keys="+sp.numKeys+" selectedKeys="+(sp.selectedKeys?sp.selectedKeys.join(","):""));
                    }
                    if(propNames.length)lines.push("  Selected properties: "+propNames.join("; "));
                }catch(eAISelectedProps){}
                try{
                    if(l.property("ADBE Text Properties")){
                        var td=l.property("ADBE Text Properties").property("ADBE Text Document").value;
                        lines.push("  Text="+String(td.text||"").substring(0,180));
                    }
                }catch(eAIText){}
            }
            if(comp.numLayers){
                names=[];
                for(i=1;i<=comp.numLayers&&i<=40;i++)names.push("["+i+"] "+comp.layer(i).name);
                lines.push("Layer index: "+names.join("; "));
            }
            return bsResult(true,"After Effects context ready.",{output:lines.join("\n")});
        }catch(e){return bsResult(false,"Could not read After Effects context: "+e.toString());}
    }

    function bsAIUnsafeReason(code){
        var checks=[
            [/\bFile\s*\(/i,"file access"],[/\bFolder\s*\(/i,"folder access"],[/\bSocket\b/i,"network access"],
            [/system\s*\.\s*callSystem/i,"shell access"],[/\$\s*\.\s*evalFile/i,"external script loading"],
            [/\beval\s*\(/i,"dynamic evaluation"],[/app\s*\.\s*executeCommand/i,"unreviewable menu commands"]
        ];
        for(var i=0;i<checks.length;i++)if(checks[i][0].test(code))return checks[i][1];
        return "";
    }

    function bsAICodeRun(p){
        var code=trimString(p.code||"");
        if(!code)return bsResult(false,"No generated code was provided.");
        code=code.replace(/^\s*```(?:jsx|javascript|js|extendscript)?\s*/i,"").replace(/\s*```\s*$/i,"");
        var unsafe=bsAIUnsafeReason(code);
        if(unsafe)return bsResult(false,"Blocked generated code because it requested "+unsafe+".");
        code=code.replace(/^\s*app\s*\.\s*beginUndoGroup\s*\([^\n\r;]*\)\s*;?/gim,"");
        code=code.replace(/^\s*app\s*\.\s*endUndoGroup\s*\(\s*\)\s*;?/gim,"");
        var opened=false;
        try{
            app.beginUndoGroup("Bipin AI");opened=true;
            var helper="function __setEase(prop,keyIndex,inSpeed,inInfluence,outSpeed,outInfluence){"+
                "if(!prop||keyIndex<1||keyIndex>prop.numKeys)return;"+
                "var ii=Math.max(.1,Math.min(100,Number(inInfluence)||33.333));"+
                "var oi=Math.max(.1,Math.min(100,Number(outInfluence)||33.333));"+
                "var dim=1,v=prop.keyValue(keyIndex),a=[],b=[],j;if(v instanceof Array)dim=v.length;"+
                "for(j=0;j<dim;j++){a.push(new KeyframeEase(Number(inSpeed)||0,ii));b.push(new KeyframeEase(Number(outSpeed)||0,oi));}"+
                "prop.setInterpolationTypeAtKey(keyIndex,KeyframeInterpolationType.BEZIER,KeyframeInterpolationType.BEZIER);"+
                "prop.setTemporalEaseAtKey(keyIndex,a,b);}";
            eval("(function(){"+helper+"\n"+code+"\n})();");
            return bsResult(true,"Applied in After Effects.");
        }catch(e){
            var where="";try{if(e.line)where=" at line "+e.line;}catch(eLine){}
            return bsResult(false,"Generated action failed"+where+": "+e.toString());
        }finally{if(opened)try{app.endUndoGroup();}catch(eUndo){}}
    }

    function bsAIGeminiChat(p){
        var key=trimString(p.apiKey||qtGeminiReadSetting("apiKey",""));
        if(!key)return bsResult(false,"Add a Gemini API key in AI settings.");
        var model=trimString(p.model||qtGeminiReadSetting("model","gemini-3.8-flash"));
        var prompt=trimString(p.prompt||"");
        if(!prompt)return bsResult(false,"Enter a message first.");
        try{
            var raw="",attempt=0,text="";
            for(attempt=0;attempt<3;attempt++){
                raw=qtGeminiCallRaw(key,model,String(p.system||""),prompt);
                try{text=qtGeminiExtractResponseText(raw);break;}
                catch(eTry){
                    if(attempt>=2||!(/high demand|temporar|overload|503|429/i.test(eTry.toString())))throw eTry;
                    $.sleep(800*(attempt+1));
                }
            }
            if(!text)throw new Error("Gemini returned no usable answer.");
            return bsResult(true,"Gemini response ready.",{output:text,model:model});
        }catch(e){return bsResult(false,"Gemini request failed: "+e.toString());}
    }

    function bsCounterApply(p){
        var comp=getActiveComp();if(!comp)return bsResult(false,"Select an active composition.");
        var layers=snapshotLayerArray(comp.selectedLayers),layer=null;
        for(var i=0;i<layers.length;i++)if(getLayerSourceTextProperty(layers[i])){layer=layers[i];break;}
        if(!layer)return bsResult(false,"Select a text layer first.");
        var startValue=Number(p.startValue);if(isNaN(startValue))return bsResult(false,"Start value must be a number.");
        var decimals=p.decimals===null||p.decimals===""?null:Number(p.decimals);if(decimals!==null&&(isNaN(decimals)||decimals<0||decimals>9))return bsResult(false,"Decimals must be between 0 and 9.");
        var unit=String(p.unit||""),suffix=unit!=="$";
        app.beginUndoGroup("Bipin Studio — Counter Formatter");
        try{
            var effects=layer.property("ADBE Effect Parade"),old=null;
            try{old=effects.property("Counter");if(old)old.remove();}catch(eOld){}
            try{old=effects.property("Counter Decimals");if(old)old.remove();}catch(eOldDec){}
            var counter=effects.addProperty("ADBE Slider Control");counter.name="Counter";counter.property(1).setValue(startValue);
            var dec=effects.addProperty("ADBE Slider Control");dec.name="Counter Decimals";dec.property(1).setValue(decimals===null?-1:decimals);
            var esc=unit.replace(/\\/g,"\\\\").replace(/\"/g,"\\\"");
            var expr='var value=Number(effect("Counter")("Slider"));\nvar d=effect("Counter Decimals")("Slider");\nvar out=(d<0)?String(Math.round(value)):value.toFixed(Math.max(0,Math.min(9,Math.round(d))));\n';
            if(unit)expr+=(suffix?'out+"'+esc+'";':'"'+esc+'"+out;');else expr+='out;';
            var source=getLayerSourceTextProperty(layer);source.expression=expr;source.expressionEnabled=true;
            return bsResult(true,"Counter formatter applied to "+layer.name+".");
        }catch(e){return bsResult(false,"Counter formatter failed: "+e.toString());}finally{app.endUndoGroup();}
    }

    function bsProjectComps(){var out=[];if(!app.project)return out;for(var i=1;i<=app.project.numItems;i++){var item=app.project.item(i);if(item instanceof CompItem)out.push(item);}return out;}
    function bsFindCompById(id){var comps=bsProjectComps();for(var i=0;i<comps.length;i++)if(String(comps[i].id)===String(id))return comps[i];return null;}
    function bsFontInfo(){
        if(!app.project)return bsResult(false,"Open an After Effects project first.");
        var fonts=getAvailableAEFonts(""),fontRows=[],used={},comps=bsProjectComps(),compRows=[],i,j,prop,doc;
        for(i=0;i<fonts.length;i++)fontRows.push({postScriptName:fonts[i].postScriptName,label:fonts[i].label});
        for(i=0;i<comps.length;i++){
            compRows.push({id:String(comps[i].id),name:comps[i].name,active:app.project.activeItem===comps[i]});
            for(j=1;j<=comps[i].numLayers;j++){prop=getLayerSourceTextProperty(comps[i].layer(j));if(!prop)continue;try{doc=prop.valueAtTime(comps[i].time,false);if(doc&&doc.font)used[String(doc.font)]=true;}catch(eUsed){}}
        }
        var usedRows=[];for(var key in used)if(used.hasOwnProperty(key))usedRows.push(key);usedRows.sort();
        return bsResult(true,"Font scan ready.",{fonts:fontRows,usedFonts:usedRows,comps:compRows,selected:bsFontSelectedData()});
    }
    function bsFontSelectedData(){
        var comp=app.project&&app.project.activeItem;if(!comp||!(comp instanceof CompItem))return null;
        var layers=snapshotLayerArray(comp.selectedLayers);
        for(var i=0;i<layers.length;i++){
            var prop=getLayerSourceTextProperty(layers[i]);if(!prop)continue;
            try{var d=prop.valueAtTime(comp.time,false);return{layer:layers[i].name,font:String(d.font||""),size:Number(d.fontSize||0),tracking:Number(d.tracking||0),leading:Number(d.leading||0),fill:d.fillColor||[1,1,1],stroke:d.strokeColor||[0,0,0],strokeWidth:Number(d.strokeWidth||0)};}catch(e){}
        }
        return null;
    }
    function bsFontLoopApply(p){
        var comp=getActiveComp();if(!comp)return bsResult(false,"Select an active composition first.");
        var incoming=p.fonts||[],fonts=[],seen={},i;
        for(i=0;i<incoming.length;i++){
            var fontName=trimString(incoming[i]);
            if(fontName&&!seen[fontName]){seen[fontName]=true;fonts.push(fontName);}
        }
        if(!fonts.length)return bsResult(false,"Choose at least one font.");
        var selected=snapshotLayerArray(comp.selectedLayers),targets=[];
        for(i=0;i<selected.length;i++)if(getLayerSourceTextProperty(selected[i]))targets.push(selected[i]);
        if(!targets.length)return bsResult(false,"Select one or more text layers first.");
        var fontParts=[];
        for(i=0;i<fonts.length;i++)fontParts.push("\""+escapeForExpressionString(fonts[i])+"\"");
        var expr="var fontArray = ["+fontParts.join(", ")+"];\n";
        expr+="if (!fontArray || fontArray.length < 1) { value; } else {\n";
        expr+="  var raw = effect('Font Index')('Slider');\n";
        expr+="  var v = Math.floor(raw); if (isNaN(v)) v = 0;\n";
        expr+="  v = ((v % fontArray.length) + fontArray.length) % fontArray.length;\n";
        expr+="  style.setFont(fontArray[v]).setText(value);\n}";
        var preserve=!!p.preserveIndex,initial=Math.round(Number(p.initialIndex)||0),applied=0,firstErr="";
        app.beginUndoGroup("Bipin Studio — Font Loop");
        try{
            for(i=0;i<targets.length;i++){
                try{
                    var layer=targets[i],hadIndex=!!getSliderEffectByName(layer,"Font Index");
                    ensureSliderEffectByName(layer,"Font Index");
                    removeEffectByName(layer,"Font Speed");removeEffectByName(layer,"Font Offset");
                    var slider=getSliderValueProperty(layer,"Font Index");
                    if(!slider)throw new Error("Font Index slider is unavailable.");
                    if(!preserve||!hadIndex)slider.setValue(initial);
                    var source=getLayerSourceTextProperty(layer);
                    source.expression=expr;source.expressionEnabled=true;applied++;
                }catch(eLayer){if(!firstErr)firstErr=eLayer.toString();}
            }
        }finally{app.endUndoGroup();}
        if(!applied)return bsResult(false,"Font Loop could not be applied"+(firstErr?": "+firstErr:"."));
        return bsResult(true,"Font Loop applied to "+applied+" text layer"+(applied===1?"":"s")+" with "+fonts.length+" font"+(fonts.length===1?"":"s")+".");
    }
    function bsExpandFontComps(comps,nested){
        var out=[],i,j,c;function add(x){if(!x)return;for(var z=0;z<out.length;z++)if(out[z]===x)return;out.push(x);}
        for(i=0;i<comps.length;i++)add(comps[i]);if(!nested)return out;
        for(i=0;i<out.length;i++){c=out[i];for(j=1;j<=c.numLayers;j++)try{if(c.layer(j).source instanceof CompItem)add(c.layer(j).source);}catch(eNested){}}
        return out;
    }
    function bsHexColor(value,fallback){var s=String(value||"").replace("#","");if(!/^[0-9a-f]{6}$/i.test(s))return fallback;return[parseInt(s.substr(0,2),16)/255,parseInt(s.substr(2,2),16)/255,parseInt(s.substr(4,2),16)/255];}
    function bsFontModifyDocument(doc,p){
        if(!doc)return false;var replace=String(p.replaceFont||"");if(replace&&String(doc.font||"").toLowerCase()!==replace.toLowerCase())return false;
        try{doc.font=String(p.newFont||doc.font);}catch(eFont){return false;}
        if(p.useSize&&Number(p.size)>0)try{doc.fontSize=Number(p.size);}catch(eSize){}
        if(p.useFill)try{doc.applyFill=true;doc.fillColor=bsHexColor(p.fill,[1,1,1]);}catch(eFill){}
        if(p.useStroke)try{if(p.strokeMode==="Remove")doc.applyStroke=false;else if(p.strokeMode==="Force"||doc.applyStroke){doc.applyStroke=true;doc.strokeColor=bsHexColor(p.stroke,[0,0,0]);doc.strokeWidth=Math.max(0,Number(p.strokeWidth)||0);}}catch(eStroke){}
        if(p.useTracking)try{doc.tracking=Number(p.tracking)||0;}catch(eTracking){}
        if(p.useLeading)try{doc.autoLeading=!!p.autoLeading;if(!p.autoLeading&&Number(p.leading)>0)doc.leading=Number(p.leading);}catch(eLeading){}
        try{if(p.useKerning&&typeof AutoKernType!=="undefined")doc.autoKernType=p.kerning==="Optical"?AutoKernType.OPTICAL_KERN:(p.kerning==="None"?AutoKernType.NO_AUTO_KERN:AutoKernType.METRIC_KERN);}catch(eKern){}
        try{if(p.useCaps&&typeof FontCapsOption!=="undefined"&&doc.fontCapsOption!==undefined)doc.fontCapsOption=p.caps==="All Caps"?FontCapsOption.FONT_ALL_CAPS:(p.caps==="Small Caps"?FontCapsOption.FONT_SMALL_CAPS:FontCapsOption.FONT_NORMAL_CAPS);}catch(eCaps){}
        return true;
    }
    function bsFontTargets(p){
        var comps=[],ids=p.compIds||[],i,j,selected,result=[];for(i=0;i<ids.length;i++){var c=bsFindCompById(ids[i]);if(c)comps.push(c);}if(!comps.length){var active=app.project&&app.project.activeItem;if(active instanceof CompItem)comps.push(active);}
        comps=bsExpandFontComps(comps,!!p.nested);
        for(i=0;i<comps.length;i++){if(p.selectedOnly){selected=snapshotLayerArray(comps[i].selectedLayers);for(j=0;j<selected.length;j++)if(getLayerSourceTextProperty(selected[j]))result.push(selected[j]);}else for(j=1;j<=comps[i].numLayers;j++)if(getLayerSourceTextProperty(comps[i].layer(j)))result.push(comps[i].layer(j));}
        return result;
    }
    function bsFontPreflight(p){var layers=bsFontTargets(p),matching=0;for(var i=0;i<layers.length;i++){var prop=getLayerSourceTextProperty(layers[i]);try{var d=prop.valueAtTime(layers[i].containingComp.time,false);if(!p.replaceFont||String(d.font||"").toLowerCase()===String(p.replaceFont).toLowerCase())matching++;}catch(e){}}return bsResult(true,matching+" of "+layers.length+" target text layer(s) match.",{targets:layers.length,matching:matching});}
    function bsFontApply(p){
        if(!p.newFont)return bsResult(false,"Choose a replacement font first.");var layers=bsFontTargets(p);if(!layers.length)return bsResult(false,"No target text layers were found.");var changed=0;
        app.beginUndoGroup("Bipin Studio — Font Tools");
        try{for(var i=0;i<layers.length;i++){
            var layer=layers[i],prop=getLayerSourceTextProperty(layer),locked=!!layer.locked;if(locked&&!p.processLocked)continue;if(locked)layer.locked=false;
            try{
                if(p.disableExpressions&&prop.expressionEnabled)prop.expressionEnabled=false;
                var oldRect=null;try{oldRect=layer.sourceRectAtTime(layer.containingComp.time,false);}catch(eOldRect){}
                var did=false;if(prop.numKeys>0&&p.allKeys){for(var k=1;k<=prop.numKeys;k++){var kd=prop.keyValue(k);if(bsFontModifyDocument(kd,p)){prop.setValueAtKey(k,kd);did=true;}}}else{var d=prop.valueAtTime(layer.containingComp.time,false);if(bsFontModifyDocument(d,p)){if(prop.numKeys>0)prop.setValueAtTime(layer.containingComp.time,d);else prop.setValue(d);did=true;}}
                if(did){changed++;if(p.autoScale&&oldRect){var nr=layer.sourceRectAtTime(layer.containingComp.time,false);if(nr&&nr.width>0&&oldRect.width>0){var ratio=oldRect.width/nr.width;if(p.smartBox&&nr.height>0&&oldRect.height>0)ratio=Math.min(ratio,oldRect.height/nr.height);var lim=Math.max(0,Number(p.scaleLimit)||10)/100;ratio=Math.max(1-lim,Math.min(1+lim,ratio));var sp=layer.property("ADBE Transform Group").property("ADBE Scale"),sv=sp.value;sp.setValue(sv.length>2?[sv[0]*ratio,sv[1]*ratio,sv[2]]:[sv[0]*ratio,sv[1]*ratio]);}}}
            }finally{if(locked)layer.locked=true;}
        }}catch(e){return bsResult(false,"Font replacement failed: "+e.toString());}finally{app.endUndoGroup();}
        return bsResult(true,"Applied "+p.newFont+" to "+changed+" of "+layers.length+" target layer(s).",{changed:changed,total:layers.length});
    }

    function bsMissingScan(){var comp=getActiveComp();if(!comp)return bsResult(false,"Select an active composition.");var rows=getMissingFootageReport(comp),out=[];for(var i=0;i<rows.length;i++)out.push({itemIndex:rows[i].itemIndex,itemId:rows[i].itemId,name:rows[i].name,path:rows[i].path,usedIn:rows[i].usedIn||[]});return bsResult(true,rows.length?rows.length+" missing item(s). Select one to choose its replacement.":"No missing footage found.",{items:out});}
    function bsMissingChoose(){var replacement=File.openDialog("Choose replacement footage");if(!replacement)return bsResult(false,"Replacement selection cancelled.");if(!replacement.exists)return bsResult(false,"The selected replacement file does not exist.");return bsResult(true,"Replacement selected.",{name:replacement.name,path:replacement.fsName});}
    function bsMissingReplace(p){var item=null;if(p.itemId)try{item=bsProjectItemById(Number(p.itemId));}catch(eId){}if(!item)try{item=app.project.item(Number(p.itemIndex));}catch(eItem){}if(!item||!(item instanceof FootageItem))return bsResult(false,"The missing footage item is no longer available. Rescan and try again.");var replacement=new File(String(p.path||""));if(!replacement.exists)return bsResult(false,"The selected replacement file no longer exists.");var oldName=String(item.name||"Missing footage"),newName=String(replacement.name||"replacement"),ok=relinkFootageItem(item,replacement);return bsResult(ok,ok?"Replaced "+oldName+" with "+newName+".":"After Effects could not replace this footage item.");}
    function bsMissingBrowse(p){var item=null;try{item=app.project.item(Number(p.itemIndex));}catch(eItem){}if(!item)return bsResult(false,"Select a missing footage item.");var replacement=File.openDialog("Choose replacement footage");if(!replacement)return bsResult(false,"Replacement cancelled.");var ok=relinkFootageItem(item,replacement);return bsResult(ok,ok?"Footage replaced.":"After Effects could not replace this footage item.");}
    function bsMissingRelinkFolder(){var comp=getActiveComp();if(!comp)return bsResult(false,"Select an active composition.");var folder=Folder.selectDialog("Choose a folder to search for missing footage");if(!folder)return bsResult(false,"Folder scan cancelled.");var missing=getMissingFootageReport(comp),relinked=0;for(var i=0;i<missing.length;i++){var sourceName=String(missing[i].path||missing[i].name).replace(/^.*[\\\/]/,"");var found=findFileByNameRecursive(folder,sourceName);if(found&&relinkFootageItem(missing[i].item,found))relinked++;}return bsResult(true,relinked+" of "+missing.length+" item(s) relinked.");}
    function bsFreezeRun(p){var comp=getActiveComp();if(!comp)return bsResult(false,"Select an active composition.");var result=freezeSelectedLayersAtPlayhead(comp,String(p.mode||"duplicate")!=="split");if(!result||!result.count)return bsResult(false,"No active image/video layer could be frozen at the playhead.");var message=result.count+" layer(s) frozen.";if(p.savePng){var still=renderCurrentFrameToProjectFolder(comp);if(still){var inserted=importStillBetweenFrozenSegments(comp,still,result.segments,comp.time);message+=" PNG saved"+(inserted?" and inserted.":".");}}return bsResult(true,message);}
    function bsMP3Info(){var comp=app.project&&app.project.activeItem,targets=comp instanceof CompItem?collectSelectedVideoSources(comp):[],names=[];for(var i=0;i<targets.length;i++)names.push(targets[i].name);var ff=resolveFFmpegExecutable()||getSavedFFmpegPath()||"";return bsResult(true,targets.length?targets.length+" selected source(s).":"Select video layers.",{ffmpegPath:ff,names:names});}
    function bsMP3Browse(){var f=File.openDialog("Select ffmpeg.exe","Executable:*.exe");if(!f)return bsResult(false,"FFmpeg selection cancelled.");var path=trimString(f.fsName||"");if(!verifyFFmpegBinary(path))return bsResult(false,"Choose a valid ffmpeg.exe file.");mp3FfmpegPathCache=path;saveFFmpegPath(path);return bsResult(true,"FFmpeg path saved.",{path:path});}
    function bsMP3Run(){var r=convertSelectedLayersToMP3(null);return bsResult(r.success>0,r.message,r);}
    function bsFLACBrowse(){var chosen=File.openDialog("Choose one or more FLAC files","FLAC Audio:*.flac",true);if(!chosen)return bsResult(false,"File selection cancelled.");var list=chosen instanceof Array?chosen:[chosen],out=[];for(var i=0;i<list.length;i++)if(list[i] instanceof File&&list[i].exists&&/\.flac$/i.test(list[i].name))out.push({path:list[i].fsName,name:list[i].name});return bsResult(out.length>0,out.length+" FLAC file(s) selected.",{files:out});}
    function bsFLACProject(){var list=collectSelectedProjectFLACFiles(),out=[];for(var i=0;i<list.length;i++)out.push({path:list[i].fsName,name:list[i].name});return bsResult(out.length>0,out.length?out.length+" project FLAC file(s) selected.":"No selected FLAC footage was found.",{files:out});}
    function bsFLACRun(p){var paths=p.paths||[],files=[];for(var i=0;i<paths.length;i++){var f=new File(paths[i]);if(f.exists&&/\.flac$/i.test(f.name))files.push(f);}if(!files.length)return bsResult(false,"Choose one or more FLAC files first.");var r=convertFLACFilesToWAV(files,!!p.addToComp,null,true);return bsResult(r.success>0,r.message||((r.success||0)+" file(s) converted."),r);}

    function bsExportExtension(format){
        if(format==="mp3")return"mp3";if(format==="wav")return"wav";if(format==="av1_webm")return"webm";return"mp4";
    }
    function bsExportAudioOnly(format){return format==="mp3"||format==="wav";}
    function bsExportRead(key,fallback){
        try{if(app.settings.haveSetting("QuickToolsExport",key))return app.settings.getSetting("QuickToolsExport",key);}catch(_e){}
        return fallback;
    }
    function bsExportRemember(pathValue){
        try{var f=new File(pathValue);if(f.parent&&f.parent.exists)app.settings.saveSetting("QuickToolsExport","outputFolder",f.parent.fsName);}catch(_e){}
    }
    function bsExportFolder(){
        var saved=trimString(bsExportRead("outputFolder",""));
        try{if(saved&&new Folder(saved).exists)return new Folder(saved).fsName;}catch(_e){}
        return getQuickToolsDownloadsFolder();
    }
    function bsExportBase(comp,source){
        var name="BipinStudio_Export";
        if(source==="layer"){
            var targets=collectSelectedVideoSources(comp);
            if(targets&&targets.length){try{name=String(targets[0].name||name).replace(/\.[^\.]+$/,"");}catch(_e){}}
        }else{try{name=String(comp.name||name);}catch(_e2){}}
        return name.replace(/[\\\/:*?"<>|]/g,"_");
    }
    function bsExportInfo(p){
        var comp=getActiveComp();if(!comp)return bsResult(false,"Select an active composition first.");
        var format=String(p.format||"mp4"),source=String(p.source||"composition");
        if(source==="layer"){var t=collectSelectedVideoSources(comp);if(!t||!t.length)return bsResult(false,"Select a video layer first.");}
        var path=bsExportFolder()+"/"+bsExportBase(comp,source)+"_export."+bsExportExtension(format);
        return bsResult(true,"Quick Export ready.",{outputPath:path,source:source==="layer"?"Selected video layer":"Active composition"});
    }
    function bsExportBrowse(p){
        var info=bsExportInfo(p);if(!info.ok)return info;
        var ext=bsExportExtension(String(p.format||"mp4")),filter=ext.toUpperCase()+":*."+ext,chosen=null;
        try{chosen=new File(info.data.outputPath).saveDlg("Choose export location",filter);}catch(_e){try{chosen=File.saveDialog("Choose export location",filter);}catch(_e2){}}
        if(!chosen)return bsResult(false,"Output selection cancelled.");
        var path=String(chosen.fsName||"");if(getFileExtensionLower(path)!==ext)path+="."+ext;bsExportRemember(path);
        return bsResult(true,"Output selected.",{path:path});
    }
    function bsExportSubtitle(){
        var f=null;try{f=File.openDialog("Choose SRT subtitle file","*.srt");}catch(_e){}
        if(!f)return bsResult(false,"Subtitle selection cancelled.");
        return bsResult(true,"Subtitle selected.",{path:f.fsName});
    }
    function bsExportTwixtorScan(p){
        var comp=getActiveComp();
        if(!comp)return bsResult(true,"",{count:0,names:[]});
        var names=[];
        for(var i=1;i<=comp.numLayers;i++){
            var l=null;try{l=comp.layer(i);}catch(eL){continue;}
            var fx=null;try{fx=l.property("ADBE Effect Parade");}catch(eF){continue;}
            if(!fx)continue;
            for(var j=1;j<=fx.numProperties;j++){
                var e=fx.property(j),nm="";
                try{nm=(String(e.name)+" "+String(e.matchName)).toLowerCase();}catch(eN){}
                if(nm.indexOf("twixtor")>=0){var en=true;try{en=e.enabled!==false;}catch(eE){}if(en)names.push(l.name);break;}
            }
        }
        return bsResult(true,names.length?(names.length+" Twixtor layer(s)"):"No Twixtor layers",{count:names.length,names:names});
    }
    function disableTwixtorEffects(comp){
        var off=[];
        for(var i=1;i<=comp.numLayers;i++){
            var l=null;try{l=comp.layer(i);}catch(eL){continue;}
            var fx=null;try{fx=l.property("ADBE Effect Parade");}catch(eF){continue;}
            if(!fx)continue;
            for(var j=1;j<=fx.numProperties;j++){
                var e=fx.property(j),nm="";
                try{nm=(String(e.name)+" "+String(e.matchName)).toLowerCase();}catch(eN){}
                if(nm.indexOf("twixtor")>=0){try{if(e.enabled){e.enabled=false;off.push(e);}}catch(eD){}}
            }
        }
        return off;
    }
    function restoreTwixtorEffects(list){
        if(!list)return;
        for(var i=0;i<list.length;i++){try{list[i].enabled=true;}catch(eR){}}
    }
    function bsExportScale(resolution){
        if(resolution==="720")return"scale=1280:-2";
        if(resolution==="1080")return"scale=1920:-2";
        if(resolution==="1440")return"scale=2560:-2";
        if(resolution==="4k")return"scale=3840:-2";
        if(resolution==="vertical")return"scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2";
        return"";
    }
    function bsBuildExportCommand(ffmpeg,input,output,p){
        var format=String(p.format||"mp4"),videoKbps=Math.round(Number(p.videoKbps||20000)),maxVideoKbps=Math.round(Number(p.maxVideoKbps||videoKbps*1.5)),audioKbps=Math.round(Number(p.audioKbps||192));
        var command='cmd.exe /c ""'+ffmpeg+'" -y -i "'+input+'" ';
        if(format==="mp3")command+='-map 0:a:0? -vn -sn -dn -c:a libmp3lame -b:a '+audioKbps+'k ';
        else if(format==="wav")command+='-map 0:a:0? -vn -sn -dn -c:a pcm_s16le ';
        else{
            var hevc=format==="hevc_mp4",av1=format==="av1_mp4"||format==="av1_webm";
            var codec=av1?"libsvtav1":(hevc?"libx265":"libx264"),audio=format==="av1_webm"?"libopus":"aac";
            command+='-map 0:v:0 -map 0:a? -c:v '+codec+' ';
            if(av1){var acrf=Number(p.crf)>0?Math.round(Number(p.crf)):(p.quality==="small"?34:(p.quality==="high"?24:30));command+='-crf '+acrf+' -preset 8 ';}
            else if(p.rateControl==="crf"){
                var crf=Number(p.crf)>0?Math.round(Number(p.crf)):(hevc?(p.quality==="small"?30:(p.quality==="high"?20:26)):(p.quality==="small"?28:(p.quality==="high"?18:23)));
                command+='-crf '+crf+' -preset medium ';
            }else{
                var bufferKbps=Math.max(maxVideoKbps*2,videoKbps*2);
                command+='-b:v '+videoKbps+'k -maxrate '+maxVideoKbps+'k -bufsize '+bufferKbps+'k -preset medium ';
            }
            command+='-pix_fmt yuv420p -c:a '+audio+' -b:a '+audioKbps+'k -shortest ';
            if(hevc)command+='-tag:v hvc1 ';
            var filters=[],scale=bsExportScale(String(p.resolution||"same"));
            if(scale)filters.push(scale);
            if(p.subtitlePath)filters.push("subtitles='"+escapeFFmpegSubtitlePath(String(p.subtitlePath))+"'");
            if(filters.length)command+='-vf "'+filters.join(",")+'" ';
            if(Number(p.fps)>0)command+='-r '+Number(p.fps)+' ';
            if(format==="mp4"||format==="hevc_mp4"||format==="av1_mp4")command+='-movflags +faststart ';
        }
        return command+'"'+output+'" 2>&1"';
    }
    function bsExportRun(p){
        var comp=getActiveComp();if(!comp)return bsResult(false,"Select an active composition first.");
        var format=String(p.format||"mp4"),source=String(p.source||"composition");
        if(!(Number(p.audioKbps)>0))return bsResult(false,"Audio bitrate must be positive.");
        if(!bsExportAudioOnly(format)&&p.rateControl!=="crf"){
            if(!(Number(p.videoKbps)>0))return bsResult(false,"Target bitrate must be positive.");
            if(!(Number(p.maxVideoKbps)>0))return bsResult(false,"Maximum bitrate must be positive.");
            if(Number(p.maxVideoKbps)<Number(p.videoKbps))return bsResult(false,"Maximum bitrate must be equal to or higher than the target bitrate.");
        }
        var outputPath=trimString(p.outputPath||"");if(!outputPath)return bsResult(false,"Choose an output location.");
        var ext=bsExportExtension(format);if(getFileExtensionLower(outputPath)!==ext)outputPath=outputPath.replace(/\.[^\.\\\/]+$/,"")+"."+ext;
        var temp=null,input="",label="";
        if(source==="layer"){
            var targets=collectSelectedVideoSources(comp);if(!targets||!targets.length)return bsResult(false,"Select a video layer first.");
            try{input=targets[0].file.fsName;label=targets[0].name;}catch(_e){}
        }else{
            var twOff=[];if(p.draftNoTwixtor){twOff=disableTwixtorEffects(comp);}
            try{
                temp=new File(Folder.temp.fsName+"/BipinStudio_Comp_"+new Date().getTime()+".avi");
                if(!renderCompositionForFFmpeg(comp,temp,function(){})){try{if(temp.exists)temp.remove();}catch(_e2){}return bsResult(false,"Composition render failed. Check the Render Queue.");}
            }finally{restoreTwixtorEffects(twOff);}
            input=temp.fsName;label=comp.name;
        }
        if(!input)return bsResult(false,"The selected source is unavailable.");
        var ffmpeg=resolveFFmpegExecutable();if(!ffmpeg){try{if(temp&&temp.exists)temp.remove();}catch(_e3){}return bsResult(false,"FFmpeg was not found. Set its path in MP3 Tools.");}
        if(p.subtitlePath){var srt=new File(String(p.subtitlePath));if(!srt.exists){try{if(temp&&temp.exists)temp.remove();}catch(_e4){}return bsResult(false,"The selected SRT file does not exist.");}}
        bsExportRemember(outputPath);
        try{system.callSystem(bsBuildExportCommand(ffmpeg,input,new File(outputPath).fsName,p));}
        catch(e){try{if(temp&&temp.exists)temp.remove();}catch(_e5){}return bsResult(false,"Export failed: "+e.toString());}
        try{if(temp&&temp.exists)temp.remove();}catch(_e6){}
        if(hasNonEmptyFile(outputPath))return bsResult(true,"Export complete: "+outputPath,{path:outputPath,source:label});
        return bsResult(false,"Export failed. Check FFmpeg, the source, and output location.");
    }

    function bsPresetInfo(){
        var comp=getActiveComp();
        if(!comp)return bsResult(false,"Select an active composition first.");
        var layers=snapshotLayerArray(comp.selectedLayers);
        if(!layers.length)return bsResult(false,"Select at least one layer first.");
        var effects=getPresetEffectChoices(layers),others=getPresetOtherChoices(layers),effectRows=[],otherRows=[];
        for(var i=0;i<effects.length;i++)effectRows.push({key:effects[i].key,label:effects[i].label});
        for(var j=0;j<others.length;j++)otherRows.push({key:others[j].key,label:others[j].label});
        return bsResult(true,"Preset contents ready.",{effects:effectRows,others:otherRows});
    }
    function bsPresetSave(p){
        var effects=p&&p.effects?p.effects:{},others=p&&p.others?p.others:{};
        var hasChoice=false,k;
        for(k in effects){if(effects[k]){hasChoice=true;break;}}
        if(!hasChoice&&p&&p.includeOther){for(k in others){if(others[k]){hasChoice=true;break;}}}
        if(!hasChoice)return bsResult(false,"Select at least one effect or animated property.");
        saveSelectedLayersAsAnimationPreset({effects:effects,others:others,includeOther:!!p.includeOther});
        return bsResult(true,"Preset exporter complete.");
    }

    function bsDropifySection(room){return room==="media"?"DropifyMediaList":"DropifyPresetList";}
    function bsDropifyLoad(room){
        var section=bsDropifySection(room),out=[],count=0;
        try{if(app.settings.haveSetting(section,"count"))count=parseInt(app.settings.getSetting(section,"count"),10)||0;}catch(_e){}
        for(var i=0;i<count;i++){
            var pk="file_"+i+"_path",nk="file_"+i+"_name";
            try{
                if(app.settings.haveSetting(section,pk)&&app.settings.haveSetting(section,nk)){
                    var path=app.settings.getSetting(section,pk),file=new File(path);
                    out.push({path:path,name:app.settings.getSetting(section,nk),exists:!!file.exists});
                }
            }catch(_e2){}
        }
        return out;
    }
    function bsDropifySave(room,items){
        var section=bsDropifySection(room);
        app.settings.saveSetting(section,"count",String(items.length));
        for(var i=0;i<items.length;i++){
            app.settings.saveSetting(section,"file_"+i+"_path",String(items[i].path||""));
            app.settings.saveSetting(section,"file_"+i+"_name",String(items[i].name||""));
        }
    }
    function bsDropifyList(p){
        var room=String(p.room||"preset")==="media"?"media":"preset",items=bsDropifyLoad(room);
        return bsResult(true,"Dropify ready.",{room:room,items:items});
    }
    function bsDropifyAdd(p){
        var room=String(p.room||"preset")==="media"?"media":"preset",file=null;
        try{
            if(p.path)file=new File(String(p.path));
            else file=room==="preset"?File.openDialog("Select an After Effects preset (.ffx)","*.ffx"):File.openDialog("Select an image, video or audio file");
        }catch(_e){}
        if(!file)return bsResult(false,"No file selected.");
        if(!file.exists)return bsResult(false,"The selected file is unavailable.");
        if(room==="preset"&&getFileExtensionLower(file.name)!=="ffx")return bsResult(false,"Choose an After Effects .ffx preset.");
        var items=bsDropifyLoad(room),key=String(file.fsName).toLowerCase().replace(/\\/g,"/");
        for(var i=0;i<items.length;i++)if(String(items[i].path).toLowerCase().replace(/\\/g,"/")===key)return bsResult(true,"That item is already saved.");
        items.push({path:file.fsName,name:file.name});
        bsDropifySave(room,items);
        return bsResult(true,"Added to Dropify.");
    }
    function bsDropifyRemove(p){
        var room=String(p.room||"preset")==="media"?"media":"preset",path=String(p.path||""),items=bsDropifyLoad(room),keep=[];
        for(var i=0;i<items.length;i++)if(items[i].path!==path)keep.push(items[i]);
        if(keep.length===items.length)return bsResult(false,"The selected Dropify item was not found.");
        bsDropifySave(room,keep);
        return bsResult(true,"Removed from Dropify.");
    }
    function bsDropifyRename(p){
        var room=String(p.room||"preset")==="media"?"media":"preset",path=String(p.path||""),name=trimString(p.name||""),items=bsDropifyLoad(room),found=false;
        if(!name)return bsResult(false,"Enter a display name.");
        for(var i=0;i<items.length;i++)if(items[i].path===path){items[i].name=name;found=true;break;}
        if(!found)return bsResult(false,"The selected Dropify item was not found.");
        bsDropifySave(room,items);
        return bsResult(true,"Dropify item renamed.");
    }
    function bsDropifyClean(p){
        var room=String(p.room||"preset")==="media"?"media":"preset",items=bsDropifyLoad(room),keep=[],removed=0;
        for(var i=0;i<items.length;i++){
            var exists=false;try{exists=new File(items[i].path).exists;}catch(_e){}
            if(exists)keep.push(items[i]);else removed++;
        }
        if(!removed)return bsResult(true,"All saved files are available.");
        bsDropifySave(room,keep);
        return bsResult(true,"Cleared "+removed+" unavailable item"+(removed===1?"":"s")+".");
    }
    function bsDropifyReplace(p){
        var room=String(p.room||"preset")==="media"?"media":"preset",path=String(p.path||""),items=bsDropifyLoad(room),index=-1,file=null;
        for(var i=0;i<items.length;i++)if(items[i].path===path){index=i;break;}
        if(index<0)return bsResult(false,"The selected Dropify item was not found.");
        try{file=room==="preset"?File.openDialog("Choose a replacement After Effects preset (.ffx)","*.ffx"):File.openDialog("Choose a replacement media file");}catch(_e){}
        if(!file)return bsResult(false,"Replacement selection cancelled.");
        if(!file.exists)return bsResult(false,"The replacement file is unavailable.");
        if(room==="preset"&&getFileExtensionLower(file.name)!=="ffx")return bsResult(false,"Choose an After Effects .ffx preset.");
        items[index].path=file.fsName;items[index].name=file.name;bsDropifySave(room,items);
        return bsResult(true,"Unavailable item replaced.");
    }
    function bsDropifyPlay(p){
        var file=new File(String(p.path||""));
        if(!file.exists)return bsResult(false,"The selected media file is unavailable.");
        if(getFileExtensionLower(file.name)==="ffx")return bsResult(false,"Play is available for media files only.");
        try{return file.execute()?bsResult(true,"Opened media in the default player."):bsResult(false,"Windows could not open the selected media.");}
        catch(e){return bsResult(false,"Could not play media: "+e.toString());}
    }
    function bsDropifyNormalizePath(path){return String(path||"").toLowerCase().replace(/\\/g,"/");}
    function bsDropifySourceFolders(){
        var out=[],section="DropifySearchFolders",count=0;
        try{if(app.settings.haveSetting(section,"count"))count=parseInt(app.settings.getSetting(section,"count"),10)||0;}catch(_e){}
        for(var i=0;i<count;i++)try{var key="folder_"+i;if(app.settings.haveSetting(section,key))out.push(app.settings.getSetting(section,key));}catch(_e2){}
        return out;
    }
    function bsDropifySaveSourceFolders(folders){
        var section="DropifySearchFolders";app.settings.saveSetting(section,"count",String(folders.length));
        for(var i=0;i<folders.length;i++)app.settings.saveSetting(section,"folder_"+i,String(folders[i]||""));
    }
    function bsDropifySourceAdd(){
        var folder=null;try{folder=Folder.selectDialog("Select a folder to include in Dropify preset search");}catch(_e){}
        if(!folder)return bsResult(false,"Source selection cancelled.");
        var folders=bsDropifySourceFolders(),key=bsDropifyNormalizePath(folder.fsName);
        for(var i=0;i<folders.length;i++)if(bsDropifyNormalizePath(folders[i])===key)return bsResult(true,"That preset source is already registered.");
        folders.push(folder.fsName);bsDropifySaveSourceFolders(folders);
        return bsResult(true,"Preset source added.");
    }
    function bsDropifySearch(p){
        var query=trimString(p.query||"").toLowerCase();
        if(!query)return bsResult(false,"Type a preset name first.");
        var roots=[],seenRoots={},seenFiles={},results=[];
        function addRoot(value){
            if(!value)return;var folder=null;try{folder=value instanceof Folder?value:new Folder(value);}catch(_e){}
            if(!folder||!folder.exists)return;var key=bsDropifyNormalizePath(folder.fsName);if(seenRoots[key])return;seenRoots[key]=true;roots.push(folder);
        }
        try{addRoot(new Folder(app.path+"/Support Files/Presets"));}catch(_eApp){}
        try{addRoot(new Folder(Folder.myDocuments.fsName+"/Adobe"));}catch(_eDocs){}
        var sources=bsDropifySourceFolders();for(var s=0;s<sources.length;s++)addRoot(sources[s]);
        var saved=bsDropifyLoad("preset");for(var x=0;x<saved.length;x++)try{var sf=new File(saved[x].path);if(sf.parent)addRoot(sf.parent);}catch(_eSaved){}
        for(var r=0;r<roots.length&&results.length<250;r++){
            var stack=[{folder:roots[r],depth:0}];
            while(stack.length&&results.length<250){
                var node=stack.pop(),children=[];try{children=node.folder.getFiles();}catch(_eRead){children=[];}
                for(var c=0;c<children.length&&results.length<250;c++){
                    var child=children[c];
                    if(child instanceof Folder){if(node.depth<12)stack.push({folder:child,depth:node.depth+1});}
                    else if(/\.ffx$/i.test(String(child.name||""))&&String(child.name||"").toLowerCase().indexOf(query)>=0){
                        var fk=bsDropifyNormalizePath(child.fsName);if(!seenFiles[fk]){seenFiles[fk]=true;results.push({path:child.fsName,name:child.name,exists:true,library:true});}
                    }
                }
            }
        }
        return bsResult(true,results.length+" preset source result"+(results.length===1?"":"s")+".",{items:results});
    }
    function bsDropifyUse(p){
        var room=String(p.room||"preset")==="media"?"media":"preset",file=new File(String(p.path||""));
        if(!file.exists)return bsResult(false,"The selected Dropify file is unavailable.");
        var comp=getActiveComp(),layers=comp?snapshotLayerArray(comp.selectedLayers):[];
        if(room==="preset"){
            if(!comp)return bsResult(false,"Select an active composition first.");
            var applyMode=String(p.applyMode||"direct");
            if(applyMode==="direct"){
                if(!layers.length)return bsResult(false,"Select one or more layers, or choose Adjustment layer mode.");
                if(!applyDropifyPresetAtLayerStarts(comp,layers,file,"Apply Dropify: "+file.displayName))return bsResult(false,"The preset could not be applied.");
                return bsResult(true,"Preset applied to "+layers.length+" layer"+(layers.length===1?"":"s")+".");
            }
            var ref=null;
            if(layers.length){
                ref=layers[0];
                for(var ri=1;ri<layers.length;ri++)if(layers[ri].index<ref.index)ref=layers[ri];
            }
            var adj=applyDropifyPresetToPlayheadAdjustment(comp,file,6,ref);
            return adj?bsResult(true,ref?"Preset applied to a composition-sized adjustment layer matching "+ref.name+" timing.":"Preset applied to a composition-sized adjustment layer at the playhead."):bsResult(false,"The preset could not be applied.");
        }
        if(comp&&layers.length){
            addDropifyMediaAtLayerStarts(comp,layers,file,"Dropify Media: "+file.displayName);
            return bsResult(true,"Media added at selected layer starts.");
        }
        var footage=importOrReuseDropifyFootageByPath(file.fsName);
        return footage?bsResult(true,"Media imported into the project."):bsResult(false,"The media file could not be imported.");
    }

    var bsFastPasteState={file:null,width:0,height:0};
    function bsPsEscape(s){return String(s||"").replace(/'/g,"''");}
    function bsFastPasteClear(){
        try{if(bsFastPasteState.file&&bsFastPasteState.file.exists)bsFastPasteState.file.remove();}catch(_e){}
        bsFastPasteState={file:null,width:0,height:0};
    }
    function bsRunHiddenPowerShell(code,prefix){
        var stamp=(new Date()).getTime(),ps=new File(Folder.temp.fsName+"/"+prefix+"_"+stamp+".ps1"),vbs=new File(Folder.temp.fsName+"/"+prefix+"_"+stamp+".vbs");
        if(!ps.open("w"))return false;ps.write(code);ps.close();
        if(!vbs.open("w")){try{ps.remove();}catch(_e){}return false;}
        vbs.write('Set s=CreateObject("WScript.Shell")\r\ns.Run "powershell.exe -ExecutionPolicy Bypass -WindowStyle Hidden -File ""'+ps.fsName+'""",0,True\r\n');vbs.close();
        try{system.callSystem('wscript.exe "'+vbs.fsName+'"');}catch(_e2){}
        try{ps.remove();}catch(_e3){}try{vbs.remove();}catch(_e4){}
        return true;
    }
    function bsFastPasteInfo(){
        var f=bsFastPasteState.file;
        return bsResult(true,"Fast Paste ready.",{loaded:!!(f&&f.exists),path:f&&f.exists?f.fsName:"",width:bsFastPasteState.width,height:bsFastPasteState.height});
    }
    function bsFastPasteLoad(){
        bsFastPasteClear();
        var file=new File(Folder.temp.fsName+"/BipinStudio_FastPaste_"+(new Date()).getTime()+".png");
        var code="Add-Type -AssemblyName System.Windows.Forms\nAdd-Type -AssemblyName System.Drawing\n$path='"+bsPsEscape(file.fsName)+"'\ntry {\n"+
            "if ([Windows.Forms.Clipboard]::ContainsImage()) {$img=[Windows.Forms.Clipboard]::GetImage();$img.Save($path,[System.Drawing.Imaging.ImageFormat]::Png);$img.Dispose();exit 0}\n"+
            "elseif ([Windows.Forms.Clipboard]::ContainsFileDropList()) {$files=[Windows.Forms.Clipboard]::GetFileDropList();$img=[System.Drawing.Image]::FromFile($files[0]);$img.Save($path,[System.Drawing.Imaging.ImageFormat]::Png);$img.Dispose();exit 0}\n"+
            "else {exit 1}} catch {exit 1}\n";
        bsRunHiddenPowerShell(code,"bs_clip");
        if(!file.exists)return bsResult(false,"Clipboard has no supported image or file.");
        var image=null,w=0,h=0;
        try{image=ScriptUI.newImage(file);if(image&&image.size){w=image.size[0];h=image.size[1];}}catch(_e){}
        if(!(w>0&&h>0)){try{file.remove();}catch(_e2){}return bsResult(false,"The clipboard image dimensions could not be read.");}
        bsFastPasteState={file:file,width:w,height:h};
        return bsResult(true,"Clipboard image loaded.",{loaded:true,path:file.fsName,width:w,height:h});
    }
    function bsFastPasteCropRect(w,h,ratio,panX,panY){
        if(!(ratio>0))return null;
        var r={left:0,top:0,width:w,height:h};
        if(w/h>ratio){r.width=Math.max(1,Math.round(h*ratio));r.left=Math.round((w-r.width)*panX);}
        else{r.height=Math.max(1,Math.round(w/ratio));r.top=Math.round((h-r.height)*panY);}
        return r;
    }
    function bsFastPasteCrop(src,dst,rect){
        var code="Add-Type -AssemblyName System.Drawing\n$src='"+bsPsEscape(src.fsName)+"'\n$dst='"+bsPsEscape(dst.fsName)+"'\n"+
            "$img=$null;$bmp=$null;$g=$null\ntry {$img=[System.Drawing.Image]::FromFile($src);$rect=New-Object System.Drawing.Rectangle("+rect.left+","+rect.top+","+rect.width+","+rect.height+");"+
            "$bmp=New-Object System.Drawing.Bitmap($rect.Width,$rect.Height);$g=[System.Drawing.Graphics]::FromImage($bmp);"+
            "$g.DrawImage($img,(New-Object System.Drawing.Rectangle(0,0,$rect.Width,$rect.Height)),$rect,[System.Drawing.GraphicsUnit]::Pixel);"+
            "$bmp.Save($dst,[System.Drawing.Imaging.ImageFormat]::Png);exit 0}catch{exit 1}finally{if($g){$g.Dispose()};if($bmp){$bmp.Dispose()};if($img){$img.Dispose()}}\n";
        bsRunHiddenPowerShell(code,"bs_crop");return dst.exists;
    }
    function bsFastPasteFolder(project){
        for(var i=1;i<=project.numItems;i++)try{if(project.item(i) instanceof FolderItem&&String(project.item(i).name).toLowerCase()==="fastpaste images")return project.item(i);}catch(_e){}
        return project.items.addFolder("FastPaste Images");
    }
    function bsFastPasteNextNumber(folder,base){
        var max=0,re=new RegExp("^"+String(base).replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(\\d+)(?:\\..+)?$","i");
        for(var i=1;i<=folder.numItems;i++)try{var m=re.exec(folder.item(i).name),n=m?parseInt(m[1],10):0;if(n>max)max=n;}catch(_e){}
        return max+1;
    }
    function bsFastPasteImport(p){
        var source=bsFastPasteState.file;
        if(!source||!source.exists)return bsResult(false,"Load an image from the clipboard first.");
        var project=app.project;if(!project)return bsResult(false,"Open an After Effects project first.");
        var comp=null;if(p.placeInComp){comp=getActiveComp();if(!comp)return bsResult(false,"Select an active composition before adding the image.");}
        var folder=bsFastPasteFolder(project),base=trimString(p.name||"Paste").replace(/[^a-zA-Z0-9_\-\s]/g,"");if(!base)base="Paste";
        var safe=base;if(p.numbering)safe=base+bsFastPasteNextNumber(folder,base);
        var root=project.file?project.file.path:Folder.temp.fsName,outFolder=new Folder(root+"/FastPaste Images");if(!outFolder.exists)outFolder.create();
        var stamp=(new Date()).getTime(),stem=safe.replace(/\s/g,"_")+(p.numbering?"":"_"+stamp),out=new File(outFolder.fsName+"/"+stem+".png");
        while(out.exists){stamp++;out=new File(outFolder.fsName+"/"+stem+"_"+stamp+".png");}
        var ratio=String(p.ratio||"original")==="original"?0:Number(p.ratio),rect=bsFastPasteCropRect(bsFastPasteState.width,bsFastPasteState.height,ratio,Number(p.panX)||0,Number(p.panY)||0);
        var ready=rect?bsFastPasteCrop(source,out,rect):source.copy(out);
        if(!ready||!out.exists)return bsResult(false,"Fast Paste could not create the output image.");
        app.beginUndoGroup("Bipin Studio — Fast Paste");
        try{
            var imported=project.importFile(new ImportOptions(out));if(!imported)throw new Error("After Effects could not import the image.");
            imported.parentFolder=folder;imported.name=safe+".png";
            if(comp){
                var layer=comp.layers.add(imported);layer.name=safe;
                var feather=Math.max(0,Number(p.feather)||0);
                if(feather>0){
                    var masks=layer.property("ADBE Mask Parade")||layer.property("Masks"),mask=masks?masks.addProperty("ADBE Mask Atom"):null;
                    if(mask){var shape=new Shape();shape.vertices=[[0,0],[imported.width,0],[imported.width,imported.height],[0,imported.height]];shape.closed=true;mask.property("ADBE Mask Shape").setValue(shape);mask.property("ADBE Mask Feather").setValue([feather,feather]);}
                }
                var scale=p.fit?Math.min(comp.width/imported.width,comp.height/imported.height)*100:Math.max(1,Number(p.scale)||100);
                layer.transform.scale.setValue([scale,scale]);layer.transform.position.setValue([comp.width/2,comp.height/2]);
                if(p.precomp)comp.layers.precompose([layer.index],safe+" Comp",true);
            }
        }catch(e){return bsResult(false,"Fast Paste import failed: "+e.toString());}
        finally{app.endUndoGroup();}
        bsFastPasteClear();
        return bsResult(true,p.placeInComp?"Image added to the active composition.":"Image imported into FastPaste Images.");
    }


    // Clean-room native creative tools ------------------------------------
    function bsMorphFindPaths(){
        var comp=getActiveComp(),out=[];if(!comp)return {comp:null,paths:out};
        var layers=comp.selectedLayers||[];
        function add(prop,layer){if(prop&&prop.propertyType===PropertyType.PROPERTY&&prop.matchName==="ADBE Vector Shape"){for(var i=0;i<out.length;i++)if(out[i].prop===prop)return;out.push({prop:prop,layer:layer});}}
        function walk(group,layer){if(!group||!group.numProperties)return;for(var i=1;i<=group.numProperties;i++){var q=group.property(i);add(q,layer);if(q&&q.propertyType!==PropertyType.PROPERTY)walk(q,layer);}}
        for(var l=0;l<layers.length;l++){var sel=layers[l].selectedProperties||[];for(var j=0;j<sel.length;j++)add(sel[j],layers[l]);}
        if(out.length<2)for(l=0;l<layers.length;l++)walk(layers[l],layers[l]);
        return {comp:comp,paths:out};
    }
    function bsMorphCheck(){
        var x=bsMorphFindPaths();if(!x.comp)return bsResult(false,"Select an active composition.");
        if(x.paths.length<2)return bsResult(false,"Select two shape Path properties: source first, target second.");
        try{var a=x.paths[0].prop.value,b=x.paths[1].prop.value;if(!a||!b||!a.vertices||!b.vertices)return bsResult(false,"The selection does not contain two editable paths.");if(a.vertices.length!==b.vertices.length)return bsResult(false,"Paths need the same vertex count ("+a.vertices.length+" vs "+b.vertices.length+").");if(!!a.closed!==!!b.closed)return bsResult(false,"Both paths must be either open or closed.");return bsResult(true,"Ready: "+a.vertices.length+" vertices · "+x.paths[0].layer.name+" → "+x.paths[1].layer.name+".",{vertices:a.vertices.length,source:x.paths[0].layer.name,target:x.paths[1].layer.name});}catch(e){return bsResult(false,"Path preflight failed: "+e.toString());}
    }
    function bsMorphEase(prop){try{for(var k=1;k<=prop.numKeys;k++){prop.setInterpolationTypeAtKey(k,KeyframeInterpolationType.BEZIER,KeyframeInterpolationType.BEZIER);prop.setTemporalEaseAtKey(k,[new KeyframeEase(0,66)],[new KeyframeEase(0,66)]);}}catch(_e){}}
    function bsMorphMaskSlice(layer,comp,index,total){
        try{var r=layer.sourceRectAtTime(comp.time,false),left=r.left+r.width*index/total,right=r.left+r.width*(index+1)/total,top=r.top,bottom=r.top+r.height,masks=layer.property("ADBE Mask Parade"),mask=masks.addProperty("ADBE Mask Atom"),sh=new Shape();sh.vertices=[[left,top],[right,top],[right,bottom],[left,bottom]];sh.closed=true;mask.name="Bipin Slice "+(index+1);mask.property("ADBE Mask Shape").setValue(sh);return true;}catch(_e){return false;}
    }
    function bsMorphApply(p){
        var check=bsMorphCheck();if(!check.ok)return check;var x=bsMorphFindPaths(),src=x.paths[0],dst=x.paths[1],frames=Math.max(1,Math.round(Number(p.frames)||12)),t0=x.comp.time,t1=t0+frames*x.comp.frameDuration;
        app.beginUndoGroup("Bipin Studio — Shape Morph");
        try{var a=src.prop.value,b=dst.prop.value;src.prop.setValueAtTime(t0,a);src.prop.setValueAtTime(t1,b);if(p.ease)bsMorphEase(src.prop);var made=0,i,dup,tr,op;
            if(p.trails){var tc=Math.max(1,Math.min(24,Math.round(Number(p.trailCount)||5))),delay=Math.max(1,Math.round(Number(p.trailDelay)||2))*x.comp.frameDuration;for(i=1;i<=tc;i++){dup=src.layer.duplicate();dup.name=src.layer.name+" — Trail "+i;dup.startTime+=i*delay;tr=dup.property("ADBE Transform Group");op=tr&&tr.property("ADBE Opacity");if(op)op.setValue(Math.max(8,70*(1-i/(tc+1))));try{dup.moveAfter(src.layer);}catch(_e1){}made++;}}
            if(p.slices){var sc=Math.max(2,Math.min(24,Math.round(Number(p.sliceCount)||5)));for(i=0;i<sc;i++){dup=src.layer.duplicate();dup.name=src.layer.name+" — Slice "+(i+1);bsMorphMaskSlice(dup,x.comp,i,sc);try{dup.moveAfter(src.layer);}catch(_e2){}made++;}src.layer.enabled=false;}
            if(p.hideTarget&&dst.layer!==src.layer)dst.layer.enabled=false;
            return bsResult(true,"Morph created over "+frames+" frames"+(made?" with "+made+" generated layer(s).":"."));
        }catch(e){return bsResult(false,"Morph failed: "+e.toString());}finally{app.endUndoGroup();}
    }
    function bsAddAnimatorProperty(group,matchName,value){try{var q=group.addProperty(matchName);if(q){q.setValue(value);return q;}}catch(_e){}return null;}
    function bsTextAnimatorApply(p){
        var x=bsSelectedLayers();if(!x)return bsResult(false,"Select one or more text layers.");var frames=Math.max(1,Math.round(Number(p.frames)||18)),t0=x.comp.time,t1=t0+frames*x.comp.frameDuration,done=0;
        app.beginUndoGroup("Bipin Studio — Text Animator");
        try{for(var i=0;i<x.layers.length;i++){var layer=x.layers[i],text=layer.property("ADBE Text Properties");if(!text)continue;var anims=text.property("ADBE Text Animators"),anim=anims?anims.addProperty("ADBE Text Animator"):null;if(!anim)continue;anim.name="Bipin Text "+(p.mode==="out"?"Out":"In");var props=anim.property("ADBE Text Animator Properties");
                bsAddAnimatorProperty(props,"ADBE Text Opacity",Math.max(0,Math.min(100,Number(p.opacity))));if(Number(p.positionX)||Number(p.positionY))bsAddAnimatorProperty(props,"ADBE Text Position 3D",[Number(p.positionX)||0,Number(p.positionY)||0,0]);if(Number(p.scale)&&Number(p.scale)!==100)bsAddAnimatorProperty(props,"ADBE Text Scale 3D",[Number(p.scale),Number(p.scale),100]);if(Number(p.rotation))bsAddAnimatorProperty(props,"ADBE Text Rotation",Number(p.rotation));if(Number(p.tracking))bsAddAnimatorProperty(props,"ADBE Text Tracking Amount",Number(p.tracking));
                var sels=anim.property("ADBE Text Selectors"),sel=sels?sels.addProperty("ADBE Text Selector"):null;if(!sel)continue;sel.name="Bipin Range";var based=sel.property("ADBE Text Range Type2");if(based)try{based.setValue(p.basedOn==="words"?3:(p.basedOn==="lines"?4:1));}catch(_e0){}
                var start=sel.property("ADBE Text Percent Start"),end=sel.property("ADBE Text Percent End"),animated=null,from,to;
                if(p.mode==="out"){if(p.direction==="reverse"){animated=end;from=0;to=100;if(start)start.setValue(0);}else{animated=start;from=100;to=0;if(end)end.setValue(100);}}
                else{if(p.direction==="reverse"){animated=end;from=100;to=0;if(start)start.setValue(0);}else{animated=start;from=0;to=100;if(end)end.setValue(100);}}
                if(animated){animated.setValueAtTime(t0,from);animated.setValueAtTime(t1,to);if(p.ease)bsMorphEase(animated);}done++;}
            return bsResult(done>0,done?"Created native text animation on "+done+" layer(s).":"Select at least one text layer.");
        }catch(e){return bsResult(false,"Text animation failed: "+e.toString());}finally{app.endUndoGroup();}
    }
    function bsProjectItemById(id){var pr=app.project;if(!pr)return null;for(var i=1;i<=pr.numItems;i++)try{if(pr.item(i).id===Number(id))return pr.item(i);}catch(_e){}return null;}
    function bsVRInfo(){
        var pr=app.project;if(!pr)return bsResult(false,"Open an After Effects project first.");var comps=[],work=[],active=getActiveComp(),i,item,parts;
        for(i=1;i<=pr.numItems;i++){item=pr.item(i);if(!(item instanceof CompItem))continue;comps.push({id:item.id,name:item.name});parts=String(item.comment||"").split("|");if(parts[0]==="BIPIN_VR_EDIT")work.push({editId:item.id,sourceId:Number(parts[1]),outputId:Number(parts[2]),mode:parts[3]||"2D",width:Number(parts[4])||item.width,name:item.name});}
        return bsResult(true,work.length+" VR workspace(s).",{comps:comps,workspaces:work,activeId:active?active.id:null});
    }
    function bsVRCreate(p){
        var pr=app.project,src=bsProjectItemById(p.sourceId);if(!pr||!(src instanceof CompItem))return bsResult(false,"Choose a source composition.");var width=Math.max(512,Math.round(Number(p.width)||1920)),ratio=String(p.aspect||"16:9"),height=ratio==="2:1"?Math.round(width/2):(ratio==="1:1"?width:Math.round(width*9/16)),mode=String(p.mode||"2D"),stamp=(new Date()).getTime();
        app.beginUndoGroup("Bipin Studio — Create VR Workspace");
        try{var edit=pr.items.addComp(src.name+" — VR "+mode+" Edit",width,height,src.pixelAspect,src.duration,src.frameRate),sourceLayer=edit.layers.add(src);sourceLayer.name="360 Source";sourceLayer.property("ADBE Transform Group").property("ADBE Position").setValue([width/2,height/2]);var sc=Math.min(width/src.width,height/src.height)*100;sourceLayer.property("ADBE Transform Group").property("ADBE Scale").setValue([sc,sc]);
            if(mode==="3D"){sourceLayer.threeDLayer=true;var cam=edit.layers.addCamera("VR Camera",[width/2,height/2]);if(p.centerCamera)cam.property("ADBE Transform Group").property("ADBE Position").setValue([width/2,height/2,-width]);if(p.nullControl){var ctl=edit.layers.addNull();ctl.name="VR Camera Control";ctl.threeDLayer=true;ctl.property("ADBE Transform Group").property("ADBE Position").setValue([width/2,height/2,0]);cam.parent=ctl;}try{cam.autoOrient=p.twoNode?AutoOrientType.CAMERA_OR_POINT_OF_INTEREST:AutoOrientType.NO_AUTO_ORIENT;}catch(_e0){}}
            if(p.edgeBlend){var guide=edit.layers.addSolid([1,.2,.2],"Edge Blend Guide",Math.max(4,Math.round(width*.01)),height,1);guide.guideLayer=true;guide.property("ADBE Transform Group").property("ADBE Opacity").setValue(35);guide.property("ADBE Transform Group").property("ADBE Position").setValue([width/2,height/2]);}
            var out=pr.items.addComp(src.name+" — VR Output",width,Math.round(width/2),src.pixelAspect,src.duration,src.frameRate),editLayer=out.layers.add(edit);editLayer.property("ADBE Transform Group").property("ADBE Position").setValue([width/2,out.height/2]);var fit=Math.min(width/edit.width,out.height/edit.height)*100;editLayer.property("ADBE Transform Group").property("ADBE Scale").setValue([fit,fit]);edit.comment="BIPIN_VR_EDIT|"+src.id+"|"+out.id+"|"+mode+"|"+width+"|"+(p.sourceAlpha?"alpha":"opaque");out.comment="BIPIN_VR_OUTPUT|"+edit.id+"|"+stamp;edit.openInViewer();return bsResult(true,mode+" VR edit and 2:1 output compositions created.",{editId:edit.id,outputId:out.id});
        }catch(e){return bsResult(false,"VR workspace failed: "+e.toString());}finally{app.endUndoGroup();}
    }
    function bsVROpen(p){var item=bsProjectItemById(p.itemId);if(!(item instanceof CompItem))return bsResult(false,"Composition was not found.");try{item.openInViewer();return bsResult(true,item.name+" opened.");}catch(e){return bsResult(false,"Could not open composition: "+e.toString());}}
    function bsVRDelete(p){var edit=bsProjectItemById(p.editId),out=bsProjectItemById(p.outputId);if(!edit&&!out)return bsResult(false,"Workspace was not found.");app.beginUndoGroup("Bipin Studio — Delete VR Workspace");try{if(out)out.remove();if(edit)edit.remove();return bsResult(true,"VR workspace deleted.");}catch(e){return bsResult(false,"Delete failed: "+e.toString());}finally{app.endUndoGroup();}}

    function bsDispatch(req){
        req=req||{};var a=String(req.action||""),p=req.payload||{},m=req.modifiers||{};
        try{
            if(a==="ping")return bsResult(true,"Bipin Studio ready.",{version:"1.4.2"});
            if(a==="selection.remember")return bsRememberSelection();
            // Sticky selection: if the timeline selection was cleared, put the
            // last clicked layers back before any layer tool runs. The polling
            // action above is excluded so the user can still deselect freely.
            bsRestoreLastSelection();
            if(a==="anchor")return bsAnchor(p.h,p.v);
            if(a==="align")return bsAlign(p.axis);
            if(a==="null"||a==="text"||a==="adjustment"||a==="camera"||a==="solid")return bsCreate(a);
            if(a==="precompose")return bsPrecompose(!!m.shift);
            if(a==="unprecompose"){var c=getActiveComp();if(!c)return bsResult(false,"Select a composition.");app.beginUndoGroup("Bipin Studio — Unprecompose");try{unprecomposeSelectedLayers(c);return bsResult(true,"Unprecompose complete.");}finally{app.endUndoGroup();}}
            if(a==="sequence")return bsSequence(!!m.shift);
            if(a==="fit")return bsFit(!!m.shift||!!p.cover);
            if(a==="ease")return bsEase();
            if(a==="stretch")return bsStretch(!!m.shift||!!p.easedOnly);
            if(a==="graph.apply")return bsApplyBezier(p.curve||[.25,.1,.25,1]);
            if(a==="graph.read")return bsReadBezier();
            if(a==="diagnostic.scan")return bsDiagnosticReport(String(p.kind||""));
            if(a==="toolsettings.get")return bsToolSettingsGet(false);
            if(a==="toolsettings.defaults")return bsToolSettingsGet(true);
            if(a==="toolsettings.save")return bsToolSettingsSave(p);
            if(a==="ai.context")return bsAIContext();
            if(a==="ai.code.run")return bsAICodeRun(p);
            if(a==="ai.gemini.chat")return bsAIGeminiChat(p);
            if(a==="gemini.settings.get")return bsGeminiSettingsGet();
            if(a==="gemini.settings.save")return bsGeminiSettingsSave(p);
            if(a==="gemini.request")return bsGeminiRequest(p);
            if(a==="gemini.apply")return bsGeminiApply(p);
            if(a==="font.loop"){applyFontLoopToSelectedTextLayer();return bsResult(true,"Font Loop closed. Keyframe the Font Index slider on the text layer.");}
            if(a==="font.loop.apply")return bsFontLoopApply(p);
            if(a==="font.info")return bsFontInfo();
            if(a==="font.selected")return bsResult(true,"Selected text style ready.",{selected:bsFontSelectedData()});
            if(a==="font.preflight")return bsFontPreflight(p);
            if(a==="font.apply")return bsFontApply(p);
            if(a==="counter.apply")return bsCounterApply(p);
            if(a==="morph.preflight")return bsMorphCheck();
            if(a==="morph.apply")return bsMorphApply(p);
            if(a==="textanim.apply")return bsTextAnimatorApply(p);
            if(a==="vr.info")return bsVRInfo();
            if(a==="vr.create")return bsVRCreate(p);
            if(a==="vr.open")return bsVROpen(p);
            if(a==="vr.delete")return bsVRDelete(p);
            if(a==="missing.scan")return bsMissingScan();
            if(a==="missing.choose")return bsMissingChoose();
            if(a==="missing.replace")return bsMissingReplace(p);
            if(a==="missing.browse")return bsMissingBrowse(p);
            if(a==="missing.relinkFolder")return bsMissingRelinkFolder();
            if(a==="freeze.run")return bsFreezeRun(p);
            if(a==="mp3.info")return bsMP3Info();
            if(a==="mp3.browse")return bsMP3Browse();
            if(a==="mp3.run")return bsMP3Run();
            if(a==="flac.browse")return bsFLACBrowse();
            if(a==="flac.project")return bsFLACProject();
            if(a==="flac.run")return bsFLACRun(p);
            if(a==="export.info")return bsExportInfo(p);
            if(a==="export.browse")return bsExportBrowse(p);
            if(a==="export.subtitle")return bsExportSubtitle();
            if(a==="export.twixtorScan")return bsExportTwixtorScan(p);
            if(a==="export.run")return bsExportRun(p);
            if(a==="beat") {openBeatMarkProWindow();return bsResult(true,"Beat Marker opened.");}
            if(a==="twixtor"){var tc=getActiveComp();if(!tc)return bsResult(false,"Select a composition.");var twUse=toolSettings;try{if(p&&(isFinite(Number(p.key14))||isFinite(Number(p.key23))||isFinite(Number(p.frameGap)))){twUse={};for(var tk in toolSettings)twUse[tk]=toolSettings[tk];twUse.twixtor={};for(var tk2 in toolSettings.twixtor)twUse.twixtor[tk2]=toolSettings.twixtor[tk2];if(isFinite(Number(p.key14)))twUse.twixtor.key14=Number(p.key14);if(isFinite(Number(p.key23)))twUse.twixtor.key23=Number(p.key23);if(isFinite(Number(p.frameGap)))twUse.twixtor.frameGap=Number(p.frameGap);}}catch(eTwMerge){}app.beginUndoGroup("Bipin Studio - Twixtor");try{runTwixtorOnSelection(tc,twUse);return bsResult(true,"Twixtor applied.");}finally{app.endUndoGroup();}}
            if(a==="fitplay")return bsFitToPlayhead(p);
            if(a==="timeremap"){addPerFrameTimeRemapToSelectedLayers();return bsResult(true,"Time Remap processed.");}
            if(a==="freeze"){openFreezeFrameWindow();return bsResult(true,"Freeze opened.");}
            if(a==="mp3"){openMP3Window();return bsResult(true,"MP3 tool opened.");}
            if(a==="flac"){openFLACWindow();return bsResult(true,"FLAC tool opened.");}
            if(a==="captions"){importSrtCaptionsToActiveComp();return bsResult(true,"Caption import complete.");}
            if(a==="counter"){applyCounterFormatterToSelectedTextLayer();return bsResult(true,"Counter processed.");}
            if(a==="font"){m.shift?applyFontLoopToSelectedTextLayer():openFontReplacerWindow();return bsResult(true,"Font tool opened.");}
            if(a==="gemini")return bsResult(true,"Gemini is available inside the extension.");
            if(a==="preset.info")return bsPresetInfo();
            if(a==="preset.save")return bsPresetSave(p);
            if(a==="preset"){return bsPresetInfo();}
            if(a==="liquid"){openLiquidGlassMaker();return bsResult(true,"Liquid Glass opened.");}
            if(a==="plugins")return bsDiagnosticReport("plugins");
            if(a==="missing"){openMissingFootageChecker();return bsResult(true,"Missing Footage opened.");}
            if(a==="dropify.list")return bsDropifyList(p);
            if(a==="dropify.add")return bsDropifyAdd(p);
            if(a==="dropify.remove")return bsDropifyRemove(p);
            if(a==="dropify.rename")return bsDropifyRename(p);
            if(a==="dropify.clean")return bsDropifyClean(p);
            if(a==="dropify.replace")return bsDropifyReplace(p);
            if(a==="dropify.play")return bsDropifyPlay(p);
            if(a==="dropify.source.add")return bsDropifySourceAdd();
            if(a==="dropify.search")return bsDropifySearch(p);
            if(a==="dropify.use")return bsDropifyUse(p);
            if(a==="dropify")return bsDropifyList(p);
            if(a==="fastpaste.info")return bsFastPasteInfo();
            if(a==="fastpaste.load")return bsFastPasteLoad();
            if(a==="fastpaste.clear"){bsFastPasteClear();return bsResult(true,"Clipboard image cleared.");}
            if(a==="fastpaste.import")return bsFastPasteImport(p);
            if(a==="fastpaste")return bsFastPasteInfo();
            if(a==="export")return bsExportInfo(p);
            if(a==="ffmpeg")return bsDiagnosticReport("ffmpeg");
            if(a==="settings")return bsToolSettingsGet(false);
            if(a==="trim.left"||a==="trim.right")return bsTrim(a.split(".")[1]);
            if(a==="split")return bsSplit();
            if(a==="duplicate")return bsDuplicate();
            if(a==="marker")return bsMarker(!!m.shift);
            if(a==="center")return bsCenter();
            if(a==="cleanup")return bsCleanup();
            if(a==="tracking")return bsTracking(!!m.shift,p);
            if(a==="texttrack")return bsTracking(true,p);
            if(a==="nav.prevMarker")return bsNav("marker",false,!!m.shift);
            if(a==="nav.nextMarker")return bsNav("marker",true,!!m.shift);
            if(a==="nav.prevLayer")return bsNav("layer",false,!!m.shift);
            if(a==="nav.nextLayer")return bsNav("layer",true,!!m.shift);
            if(a==="align.playheadLeft")return bsAlignEdge(false);
            if(a==="align.playheadRight")return bsAlignEdge(true);
            if(a==="extend.left")return bsExtend(false,!!m.shift);
            if(a==="extend.right")return bsExtend(true,!!m.shift);
            return bsResult(false,"Unknown action: "+a);
        }catch(e){return bsResult(false,"Action failed: "+e.toString());}
    }

    return { dispatch: bsDispatch };
})();

// CEP bridge JSON helpers deliberately avoid ExtendScript's optional built-in
// JSON object. Some After Effects versions do not provide it, which previously
// caused both the dispatcher and its catch block to return an empty response.
function bipinStudioJsonQuote(value) {
    return "\"" + String(value === undefined || value === null ? "" : value)
        .replace(/\\/g, "\\\\")
        .replace(/"/g, "\\\"")
        .replace(/\r/g, "\\r")
        .replace(/\n/g, "\\n")
        .replace(/\t/g, "\\t")
        .replace(/\f/g, "\\f")
        .replace(/\x08/g, "\\b") + "\"";
}

function bipinStudioJsonStringify(value) {
    if (value === null || value === undefined) return "null";
    var type = typeof value;
    if (type === "string") return bipinStudioJsonQuote(value);
    if (type === "number") return isFinite(value) ? String(value) : "null";
    if (type === "boolean") return value ? "true" : "false";
    if (value instanceof Array) {
        var arrayParts = [];
        for (var i = 0; i < value.length; i++) {
            arrayParts.push(bipinStudioJsonStringify(value[i]));
        }
        return "[" + arrayParts.join(",") + "]";
    }
    if (type === "object") {
        var objectParts = [];
        for (var key in value) {
            if (!value.hasOwnProperty || value.hasOwnProperty(key)) {
                var member = value[key];
                if (typeof member !== "function") {
                    objectParts.push(
                        bipinStudioJsonQuote(key) + ":" +
                        bipinStudioJsonStringify(member)
                    );
                }
            }
        }
        return "{" + objectParts.join(",") + "}";
    }
    return "null";
}

function bipinStudioJsonParse(text) {
    var source = String(text || "");
    try {
        if (typeof JSON !== "undefined" && JSON.parse) return JSON.parse(source);
    } catch (eNativeJson) {}
    // Input is generated exclusively by JSON.stringify in the local CEP panel.
    return eval("(" + source + ")");
}

function bipinStudioDispatch(jsonText) {
    try {
        var req = (typeof jsonText === "string") ?
            bipinStudioJsonParse(jsonText) : jsonText;
        return bipinStudioJsonStringify(BipinStudioCore.dispatch(req));
    } catch (e) {
        return bipinStudioJsonStringify({
            ok: false,
            message: "Bridge error: " + e.toString(),
            data: null
        });
    }
}
