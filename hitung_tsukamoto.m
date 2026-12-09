function hasil = hitung_tsukamoto(suhu, kelembapan, mode)
    % Konversi eksplisit ke double agar aman dipanggil dari Python matlab.engine
    suhu = double(suhu);
    kelembapan = double(kelembapan);
    is_replikasi = strcmp(mode, 'replikasi_jurnal');

    % =========================================================================
    % 1. FUZZIFIKASI INPUT SUHU (Persamaan 3 - 6 Bersih)
    % =========================================================================
    mu_s.sangat_dingin = bahu_kiri(suhu, 15, 20);
    mu_s.dingin        = segitiga(suhu, 15, 22.5, 30);
    mu_s.hangat        = segitiga(suhu, 25, 30, 35);
    mu_s.panas         = bahu_kanan(suhu, 30, 35);

    % =========================================================================
    % 2. FUZZIFIKASI INPUT KELEMBAPAN (Persamaan 7 - 10 Bersih)
    % =========================================================================
    if is_replikasi
        % Mode Replikasi Jurnal: menggunakan batas SK asli [25, 30] (ada dead zone di 30%)
        mu_k.sangat_kering = bahu_kiri(kelembapan, 25, 30);
    else
        % Mode Tsukamoto Murni: pelebaran SK ke [25, 35] (anti dead-zone)
        mu_k.sangat_kering = bahu_kiri(kelembapan, 25, 35);
    end
    mu_k.kering        = segitiga(kelembapan, 30, 45, 60);
    mu_k.lembap        = segitiga(kelembapan, 55, 70, 85);
    mu_k.sangat_lembap = bahu_kanan(kelembapan, 70, 85);

    % Mereplikasi anomali jurnal hlm. 151: mu_K = 1 dan mu_L = 1 bersamaan saat RH = 70%
    if is_replikasi && kelembapan == 70
        mu_k.kering = 1.0;
    end

    % =========================================================================
    % 3. EVALUASI 16 ATURAN FUZZY (AF1 - AF16) DENGAN OPERATOR MIN
    % =========================================================================
    % Pasangan derajat keanggotaan sesuai urutan Tabel 1 (AF1 s.d. AF16)
    pasangan_mu = [
        mu_s.sangat_dingin, mu_k.sangat_kering;  % AF1  -> Cepat
        mu_s.dingin,        mu_k.sangat_kering;  % AF2  -> Cepat
        mu_s.hangat,        mu_k.sangat_kering;  % AF3  -> Cepat
        mu_s.panas,         mu_k.sangat_kering;  % AF4  -> Cepat
        mu_s.sangat_dingin, mu_k.kering;         % AF5  -> Lambat
        mu_s.dingin,        mu_k.kering;         % AF6  -> Lambat
        mu_s.hangat,        mu_k.kering;         % AF7  -> Cepat
        mu_s.panas,         mu_k.kering;         % AF8  -> Cepat
        mu_s.sangat_dingin, mu_k.lembap;         % AF9  -> Lambat
        mu_s.dingin,        mu_k.lembap;         % AF10 -> Lambat
        mu_s.hangat,        mu_k.lembap;         % AF11 -> Cepat
        mu_s.panas,         mu_k.lembap;         % AF12 -> Cepat
        mu_s.sangat_dingin, mu_k.sangat_lembap;  % AF13 -> Lambat
        mu_s.dingin,        mu_k.sangat_lembap;  % AF14 -> Lambat
        mu_s.hangat,        mu_k.sangat_lembap;  % AF15 -> Lambat
        mu_s.panas,         mu_k.sangat_lembap   % AF16 -> Cepat
    ];

    % Konsekuen output per aturan: 1 = PWM Cepat (naik), 0 = PWM Lambat (turun)
    konsekuen_cepat = [1, 1, 1, 1,  0, 0, 1, 1,  0, 0, 1, 1,  0, 0, 0, 1];

    alpha = zeros(1, 16);
    z     = zeros(1, 16);

    for i = 1:16
        alpha(i) = min(pasangan_mu(i, 1), pasangan_mu(i, 2));
    end

    % =========================================================================
    % 4. INVERS KURVA MONOTON & DEFUZZIFIKASI (WEIGHTED AVERAGE)
    % =========================================================================
    if is_replikasi
        % --- MODE A: REPLIKASI JURNAL (HLM. 151-152) ---
        % Penulis menghitung Z = alpha * 1023, lalu mencari alpha_baru = (1023 - Z)/1023,
        % tetapi tetap membagi dengan jumlah alpha lama (1.6) sehingga muncul 613.8
        alpha_baru = zeros(1, 16);
        for i = 1:16
            if alpha(i) > 0
                z(i) = alpha(i) * 1023;
                alpha_baru(i) = (1023 - z(i)) / 1023;
            end
        end

        penyebut = sum(alpha);
        if penyebut == 0
            pwm_akhir = 0;
        else
            pwm_akhir = sum(alpha_baru .* z) / penyebut;
        end
    else
        % --- MODE B: TSUKAMOTO MURNI (HASIL KOREKSI EL) ---
        for i = 1:16
            if alpha(i) > 0
                if konsekuen_cepat(i) == 1
                    % PWM Cepat (Linear Naik): z = 1023 * alpha
                    z(i) = 1023 * alpha(i);
                else
                    % PWM Lambat (Linear Turun): z = 1023 - (1023 * alpha)
                    z(i) = 1023 - (1023 * alpha(i));
                end
            end
        end

        penyebut = sum(alpha);
        if penyebut == 0
            pwm_akhir = 0;
        else
            pwm_akhir = sum(alpha .* z) / penyebut;
        end
    end

    % =========================================================================
    % 5. BUNGKUS OUTPUT STRUCT UNTUK PYTHON FASTAPI
    % =========================================================================
    hasil.mu_suhu = mu_s;
    hasil.mu_kelembapan = mu_k;

    aturan(16) = struct('kode', '', 'konsekuen', '', 'aktif', false, 'alpha', 0, 'z', 0);
    for i = 1:16
        aturan(i).kode  = sprintf('AF%d', i);
        if konsekuen_cepat(i) == 1
            aturan(i).konsekuen = 'PWM Cepat';
        else
            aturan(i).konsekuen = 'PWM Lambat';
        end
        aturan(i).aktif = alpha(i) > 0;
        aturan(i).alpha = alpha(i);
        aturan(i).z     = z(i);
    end
    hasil.aturan = aturan;

    hasil.pwm_akhir = pwm_akhir;
    hasil.duty_cycle = (pwm_akhir / 1023) * 100;
    hasil.kategori_aktuator = tentukan_kategori(pwm_akhir);
end

% ==================== FUNGSI PEMBANTU KURVA KEANGGOTAAN ====================

function mu = bahu_kiri(x, a, b)
    if x <= a
        mu = 1;
    elseif x >= b
        mu = 0;
    else
        mu = (b - x) / (b - a);
    end
end

function mu = segitiga(x, a, b, c)
    if x <= a || x >= c
        mu = 0;
    elseif x <= b
        mu = (x - a) / (b - a);
    else
        mu = (c - x) / (c - b);
    end
end

function mu = bahu_kanan(x, a, b)
    if x <= a
        mu = 0;
    elseif x >= b
        mu = 1;
    else
        mu = (x - a) / (b - a);
    end
end

function kat = tentukan_kategori(pwm)
    if pwm <= 0
        kat = 'Mati';
    elseif pwm < 511.5
        kat = 'Lambat';
    elseif pwm == 511.5
        kat = 'Seimbang (Normal)';
    else
        kat = 'Cepat';
    end
end
