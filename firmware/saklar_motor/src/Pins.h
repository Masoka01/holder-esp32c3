#pragma once

// ------------------------------------------------------------
//  Pemetaan pin — input di depan, output relay sesudahnya.
//
//  INPUT        : Fuel 0 | High 1 | Beam 8
//  OUTPUT relay : Kota 3 | Dekat 4 | Jauh 5 | Jok 6 | Starter 7
//
//  Tidak dipakai: 9 (strapping), 18/19 (USB), 20/21 (UART).
//  GPIO8 juga strapping + LED onboard (SuperMini): jangan tahan
//  tombol Beam saat board dinyalakan.
// ------------------------------------------------------------
constexpr int pinBtnFuel = 0;
constexpr int pinSwHigh  = 1;
constexpr int pinBtnBeam = 8;

constexpr int pinKota    = 3;
constexpr int pinDekat   = 4;
constexpr int pinJauh    = 5;
constexpr int pinJok     = 6;
constexpr int pinStarter = 7;
