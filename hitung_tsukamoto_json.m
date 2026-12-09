function json_str = hitung_tsukamoto_json(suhu, kelembapan, mode)
    % Wrapper tipis untuk memanggil hitung_tsukamoto.m asli milik Habi
    % dan mengubah struct hasil menjadi string JSON valid.
    % Kompatibel di SEMUA versi MATLAB (termasuk R2007b s.d. R2025b) tanpa jsonencode.

    h = hitung_tsukamoto(suhu, kelembapan, mode);

    % Bangun array JSON 16 aturan (AF1 - AF16)
    aturan_parts = cell(1, length(h.aturan));
    for i = 1:length(h.aturan)
        a = h.aturan(i);
        if a.aktif
            aktif_str = 'true';
        else
            aktif_str = 'false';
        end
        aturan_parts{i} = sprintf( ...
            '{"kode":"%s","konsekuen":"%s","aktif":%s,"alpha":%.10g,"z":%.10g}', ...
            a.kode, a.konsekuen, aktif_str, double(a.alpha), double(a.z) ...
        );
    end

    aturan_json = aturan_parts{1};
    for i = 2:length(aturan_parts)
        aturan_json = [aturan_json, ',', aturan_parts{i}]; %#ok<AGROW>
    end

    ms = h.mu_suhu;
    mk = h.mu_kelembapan;

    json_str = sprintf( ...
        ['{"mu_suhu":{"sangat_dingin":%.10g,"dingin":%.10g,"hangat":%.10g,"panas":%.10g},' ...
         '"mu_kelembapan":{"sangat_kering":%.10g,"kering":%.10g,"lembap":%.10g,"sangat_lembap":%.10g},' ...
         '"aturan":[%s],' ...
         '"pwm_akhir":%.10g,"duty_cycle":%.10g,"kategori_aktuator":"%s"}'], ...
        double(ms.sangat_dingin), double(ms.dingin), double(ms.hangat), double(ms.panas), ...
        double(mk.sangat_kering), double(mk.kering), double(mk.lembap), double(mk.sangat_lembap), ...
        aturan_json, ...
        double(h.pwm_akhir), double(h.duty_cycle), h.kategori_aktuator ...
    );
end
