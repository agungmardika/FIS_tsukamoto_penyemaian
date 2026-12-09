% 1. Pembuktian Kasus Jurnal (27 C, 70% RH -> harus 613.80)
r1 = hitung_tsukamoto(27, 70, 'replikasi_jurnal');
fprintf('1. Replikasi Jurnal (27C, 70%%) : PWM = %.2f (Target: 613.80)\n', r1.pwm_akhir);

% 2. Set Poin Tsukamoto Murni (27 C, 70% RH -> harus 511.50 | 50.0%)
r2 = hitung_tsukamoto(27, 70, 'tsukamoto_murni');
fprintf('2. Set Poin Murni   (27C, 70%%) : PWM = %.2f | Duty = %.1f%% (Target: 511.50)\n', r2.pwm_akhir, r2.duty_cycle);

% 3. Ekstrem Siang Pukul 12.00 (38 C, 40% RH -> harus 682.00 | 66.7%)
r3 = hitung_tsukamoto(38, 40, 'tsukamoto_murni');
fprintf('3. Ekstrem Siang    (38C, 40%%) : PWM = %.2f | Duty = %.1f%% (Target: 682.00)\n', r3.pwm_akhir, r3.duty_cycle);

% 4. Ekstrem Dini Hari Pukul 03.00 (24 C, 95% RH -> harus 204.60 | 20.0%)
r4 = hitung_tsukamoto(24, 95, 'tsukamoto_murni');
fprintf('4. Ekstrem DiniHari (24C, 95%%) : PWM = %.2f | Duty = %.1f%% (Target: 204.60)\n', r4.pwm_akhir, r4.duty_cycle);
