migrate((app) => {
    try {
        var settings = app.settings();
        if (settings && settings.logs) {
            settings.logs.maxDays = 30;
            if (typeof app.save === 'function') {
                app.save(settings);
            } else if (typeof app.saveNoValidate === 'function') {
                app.saveNoValidate(settings);
            }
            console.log('[MIGRATION] Successfully updated logs.maxDays to 30');
        }
    } catch (e) {
        console.log('[MIGRATION] Error updating logs settings:', e);
    }
});
