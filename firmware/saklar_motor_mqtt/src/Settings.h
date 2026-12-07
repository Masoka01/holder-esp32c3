#pragma once

#include "Config.h"

// Simpan di NVS namespace "motor". Header magic + versi membuat data
// kosong/rusak/versi lama otomatis kembali ke setelan bawaan.
Settings settingsLoad();
void     settingsSave(const Settings &settings);
Settings settingsDefaults();
