#pragma once

// ------------------------------------------------------------
//  Pemetaan pin — input di depan, output relay sesudahnya.
//
//  INPUT        : Fuel 0 | High 1 | Beam 3
//  OUTPUT relay : Kota 4 | Dekat 5 | Jauh 6 | Jok 7 | Starter 10
//
//  Tidak dipakai: 2, 8, 9 (8/9 strapping; GPIO8 juga LED onboard),
//  18/19 (USB), 20/21 (UART).
// ------------------------------------------------------------
constexpr int pinBtnFuel = 0;
constexpr int pinSwHigh  = 1;
constexpr int pinBtnBeam = 3;

constexpr int pinKota    = 4;
constexpr int pinDekat   = 5;
constexpr int pinJauh    = 6;
constexpr int pinJok     = 7;
constexpr int pinStarter = 10;
