#pragma once

// ------------------------------------------------------------
//  Pemetaan pin — input di depan, output relay sesudahnya.
//
//  INPUT        : Kota 0 | Dekat 1 | Jauh 3   (aktif LOW)
//  OUTPUT relay : Kota 4 | Dekat 5 | Jauh 6 | Jok 7 | Starter 10
//
//  Tidak dipakai: 2, 8, 9 (8/9 strapping; GPIO8 juga LED onboard),
//  18/19 (USB), 20/21 (UART).
// ------------------------------------------------------------
constexpr int pinInKota  = 0;  // saklar lampu kota / senja
constexpr int pinInDekat = 1;  // saklar lampu dekat
constexpr int pinInJauh  = 3;  // tombol jauh (momentary)

constexpr int pinKota    = 4;
constexpr int pinDekat   = 5;
constexpr int pinJauh    = 6;
constexpr int pinJok     = 7;
constexpr int pinStarter = 10;
