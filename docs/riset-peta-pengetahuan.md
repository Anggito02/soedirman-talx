# Riset: cara membentuk mind map dan peta konsep

- **Tanggal:** 26 November 2026, atas permintaan pemilik proyek.
- **Sifat dokumen:** bahan tanya-jawab sebelum ada keputusan. Belum masuk `docs/PLAN.md` dan belum ada kode yang
  diubah.
- **Batasan proyek:**
  - paket gratis Workers AI (10.000 neuron per hari, dipakai bersama dengan produksi);
  - model gemma SEA-LION v4 27B;
  - kode berjalan di Cloudflare Workers (JavaScript, tanpa pustaka Python);
  - satu pemanggilan Worker paling banyak membuat 50 permintaan keluar.

## 1. Cara kerja sekarang (ringkas)

| Peta | Cara | AI? |
|---|---|---|
| Peta konsep rekaman | Ekstraksi per topik: konsep, definisi, dan hubungan berlabel kata kerja, dengan nomor segmen sebagai sumber. Lalu AI menyusun peta (paling banyak 10 konsep, satu pusat, semua tersambung). Kode membuang butir tanpa sumber dan hubungan ke konsep yang tidak ada. | Ya, 2 tahap |
| Tata letak peta konsep | Konsep dengan hubungan terbanyak (*degree*) menjadi pusat. Lapis disusun dengan *breadth-first search*, dan sudut cabang dibagi menurut jumlah daun (*radial tree layout*). | Tidak |
| Peta konsep brain | Konsep dari tiap rekaman disatukan: nama sama persis, lalu embedding bge-m3 dengan kemiripan kosinus (0,92 dianggap sama; 0,82–0,92 ditanyakan ke AI). Peta menampilkan paling banyak 15 konsep. | Embedding, ditambah AI untuk kasus ragu |
| Mind map | Pohon dari summary: pusat = judul rekaman, cabang = topik, ranting = kalimat penjelasan (paling banyak 6), ditambah cabang Tindak lanjut. | Tidak |

Dalam istilah literatur:
- peta konsep kita adalah *concept map* gaya Novak, yaitu proposisi "konsep → kata kerja → konsep", yang dibentuk
  lewat *LLM-based knowledge graph extraction*;
- mind map kita adalah *salient-sentence mind map*, yaitu pohon berisi kalimat penting.

## 2. Metode yang dipakai praktisi dan peneliti

### A. Ekstraksi konsep dan hubungan

| Metode | Inti | Catatan untuk proyek ini |
|---|---|---|
| **Ekstraksi graf pengetahuan dengan LLM** (zero-shot atau few-shot, dipecah per bagian) | LLM menulis entitas dan hubungan per potongan teks. Penelitian 2025 menunjukkan memecah per bagian (*section-level*) dan memecah tugas (*decomposed prompting*) memberi hasil terbaik. | **Sudah dipakai.** Ekstraksi kita sudah per topik. Bisa diperkuat dengan contoh (few-shot) di instruksi, tanpa tambah panggilan AI. |
| **GraphRAG (Microsoft)** | Ekstraksi entitas dan hubungan beserta deskripsi dan *bobot kekuatan*, lalu entitas kembar digabung, lalu graf dibagi menjadi komunitas (algoritma Leiden), lalu tiap komunitas diringkas LLM. | Pola yang paling dekat dengan peta tingkat brain. Bagian yang murah: **deteksi komunitas** (algoritma graf, tanpa AI) dan **bobot hubungan**. Ringkasan per komunitas memakai AI, jadi butuh neuron. |
| **KeyBERT, TextRank, dan jaringan ko-okurensi** | Frasa kunci dipilih dengan embedding (KeyBERT) atau PageRank atas graf kata yang muncul berdekatan (TextRank). Graf ko-okurensi lalu dikelompokkan dengan deteksi komunitas; tiap kelompok menjadi "konsep". | Cocok tanpa LLM, tetapi pustakanya Python dan graf mentahnya terlalu padat. Untuk kita, LLM sudah memberi konsep yang lebih rapi. **Tidak disarankan** sebagai pengganti; paling jauh dipakai sebagai pemeriksa silang. |
| **BERTopic (model topik bertingkat)** | Embedding kalimat, lalu UMAP dan HDBSCAN, lalu topik dan subtopik. Dipakai untuk transkrip wawancara dan debat. | Butuh banyak dokumen dan Python. Untuk satu rekaman, topik dari LLM sudah cukup. Bisa dipertimbangkan kelak untuk brain berisi puluhan rekaman. |
| **Model khusus mind map** (sequence-to-graph EMNLP 2021, CMGN AAAI 2024) | Jaringan saraf yang dilatih untuk memilih kalimat atau potongan kunci dan menyusun pohonnya. Ada dua jenis: *salient-sentence mind map* (kalimat utuh) dan *key-snippet mind map* (potongan frasa). | Model harus dilatih dan dijalankan sendiri, jadi **tidak layak** di paket gratis. Konsepnya berguna: ranting berupa **frasa pendek** lebih mudah dibaca daripada kalimat utuh. |

### B. Menyatukan konsep yang sama (*entity resolution*)

Praktik yang umum: kelompokkan kandidat dulu (*blocking*), lalu biarkan aturan memutuskan kasus yang jelas, dan
panggil LLM hanya untuk kasus ragu. **Pola ini sudah kita pakai.** Penyempurnaan yang dianjurkan literatur:
- **Embedding gabungan nama dan definisi**, bukan nama saja, supaya "Dana desa" dan "Anggaran desa" dengan definisi
  sama lebih mudah dikenali.
- **Sinyal tetangga:** dua konsep yang terhubung ke konsep-konsep yang sama kemungkinan besar konsep yang sama.
- **Ambang tinggi untuk mencegah penggabungan berlebih.** Ini sejalan dengan aturan kita "bila ragu, anggap berbeda".
  Ambang 0,92 dan 0,82 tetap perlu dikalibrasi dengan data nyata.

### C. Menentukan konsep pusat dan susunan peta (analisis graf)

| Ukuran | Artinya | Dipakai untuk |
|---|---|---|
| *Degree* (jumlah hubungan) | Konsep yang paling banyak disambung | **Dipakai sekarang** untuk memilih pusat |
| *PageRank* | Konsep penting karena disambung konsep penting lain; memperhitungkan arah panah | Memilih pusat dan urutan konsep yang lebih stabil daripada *degree* |
| *Betweenness* | Konsep yang menjadi jembatan antarkelompok | Menandai konsep penghubung antar-rekaman di peta brain |
| Deteksi komunitas (Louvain atau Leiden) | Kelompok konsep yang saling rapat | Mewarnai atau melipat kelompok di peta brain yang besar |

Semua ukuran ini dihitung dengan kode biasa dalam milidetik untuk puluhan konsep, **tanpa neuron AI**.

### D. Kerangka analisis per jenis sesi

Analis kualitatif profesional tidak memakai satu bentuk peta untuk semua jenis percakapan.

| Jenis sesi | Metode yang lazim | Bentuk mind map yang cocok |
|---|---|---|
| **Rapat** | **IBIS / dialogue mapping**: Isu → Posisi atau usulan → Argumen pro dan kontra → Keputusan. Sudah ada penelitian yang memakai LLM untuk membuat peta IBIS dari transkrip rapat. | Pohon "pertanyaan → usulan → alasan → keputusan", ditambah siapa yang mengusulkan |
| **Interview** | **Analisis tematik** (Braun & Clarke) dan *affinity mapping*: kutipan → kode → tema | Pohon "tema → kode → kutipan" (bagian "Tema dan kutipan" kita sudah separuh jalan) |
| **Pembelajaran** | **Concept map Novak**: hierarki dari konsep umum ke khusus, ditambah *cross-link* antarcabang dan contoh | Pohon "topik → konsep → contoh", dengan garis silang antarcabang |
| **Lainnya** | Ringkasan bertingkat (*key-fact tree*: akar → cabang → daun) | Seperti mind map sekarang |

## 3. Cara menilai mutu peta

1. **Kesetiaan pada sumber** (*faithfulness*):
   - setiap konsep, hubungan, dan ranting harus bisa ditunjuk ke segmen transkrip. Kita sudah mewajibkan nomor
     segmen;
   - literatur 2025 menambahkan dua ukuran, **kelengkapan** dan **keringkasan**.
2. **Skor struktur Novak**, yang bisa dihitung otomatis:
   - proposisi sah: 1 poin;
   - tiap tingkat hierarki: 5 poin;
   - tiap percabangan: 1 poin;
   - tiap *cross-link* yang bermakna: 10 poin;
   - contoh: 1 poin.

   Kritiknya: skor hitungan semata bisa memberi nilai sama untuk daftar datar. Karena itu skor ini hanya pelengkap
   penilaian manusia.
3. **Temuan studi pengguna** (makalah CHI EA 2025 yang muncul di hasil pencarian; makalah lengkapnya belum dibaca,
   jadi rinciannya perlu dicek): mind map buatan LLM bagus menangkap konsep pusat, tetapi **lemah di susunan
   hierarki dan keterkaitan dengan konteks**. Ini menguatkan alasan agar hierarki disusun dengan aturan atau kerangka
   per jenis sesi, bukan diserahkan bebas ke LLM.
4. **Untuk set uji kita (bagian 24):** skor struktur dan pemeriksaan sumber bisa ditambahkan ke rubrik, tanpa
   panggilan AI tambahan.

## 4. Usulan, urut dari yang paling murah

| No | Usulan | Biaya AI | Dampak |
|---|---|---|---|
| 1 | Pusat peta konsep dipilih dengan **PageRank**, bukan *degree* | 0 | Pusat lebih tepat bila banyak konsep punya jumlah hubungan sama |
| 2 | Ranting mind map berupa **frasa pendek** (*key-snippet*), bukan kalimat utuh. Dipotong dengan aturan dari kalimat summary yang ada. | 0 | Mind map lebih mudah dipindai, terutama di HP |
| 3 | **Mind map per jenis sesi**: Rapat memakai IBIS, Interview memakai tema → kode → kutipan, Pembelajaran memakai konsep → contoh. Bahannya bagian khusus yang sudah disusun (bagian 23). | 0 bila hanya menyusun ulang data yang ada; bertambah bila butuh kolom baru seperti "argumen pro/kontra" | Mind map benar-benar sesuai cara orang menganalisis jenis sesi itu |
| 4 | **Deteksi komunitas** di peta brain: konsep dikelompokkan dan diberi warna, kelompok bisa dilipat, dan konsep jembatan (*betweenness*) ditandai | 0 | Peta brain tetap terbaca saat konsepnya lebih dari 15 |
| 5 | **Bobot hubungan** (berapa rekaman atau segmen yang mendukung sebuah hubungan), ditampilkan sebagai ketebalan garis | 0 (dihitung dari data yang ada) | Hubungan yang sering muncul terlihat lebih kuat |
| 6 | Penyatuan konsep memakai **embedding nama + definisi** dan **sinyal tetangga** | Sedikit: embedding dihitung ulang untuk konsep baru | Lebih sedikit konsep kembar di peta brain |
| 7 | **Contoh (few-shot)** di instruksi ekstraksi dan peta | Sedikit lebih banyak token per panggilan | Hubungan lebih konsisten. Perlu diuji dengan set uji supaya tidak memboroskan jatah. |
| 8 | Ringkasan per kelompok konsep di peta brain, gaya GraphRAG | Satu panggilan per kelompok | Bagus untuk brain besar, tetapi paling mahal. Tunda sampai model atau paket diganti. |

**Tidak disarankan sekarang:**
- BERTopic, KeyBERT, dan TextRank sebagai pengganti LLM (butuh Python dan banyak data);
- model mind map khusus (harus dilatih dan dijalankan sendiri).

## 5. Pertanyaan untuk pemilik (bahan tanya-jawab)

1. Mana yang paling terasa kurang saat memakai: peta konsep rekaman, peta konsep brain, atau mind map?
2. Mind map per jenis sesi (usulan 3): perlu untuk ketiga jenis, atau mulai dari satu (mis. Rapat dengan IBIS)?
3. Ranting mind map: frasa pendek saja, atau frasa yang bisa diketuk untuk melihat kalimat lengkapnya?
4. Peta brain: cukup dikelompokkan dan diberi warna, atau kelompok juga bisa dilipat?
5. Skor struktur Novak perlu ditambahkan ke set uji untuk membandingkan model kelak?

## Sumber

- Galletti, Blin & Ilkou, *Automated Concept Map Extraction from Text*, LDK 2025 — https://aclanthology.org/2025.ldk-1.10
- Zhai, tinjauan sistematis pembuatan concept map dengan LLM, arXiv 2509.14554 — https://web3.arxiv.org/abs/2509.14554?context=cs
- Han, tesis Emory 2025 tentang concept map dengan LLM — https://etd.library.emory.edu/downloads/q524jq28m?locale=en
- Ghanem & Cruz, *Fine-tuning or prompting on LLMs: evaluating knowledge graph construction task*, 2025 — https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12237976/
- Edge dkk., *From Local to Global: A GraphRAG Approach to Query-Focused Summarization* — https://arxiv.org/abs/2404.16130
- Microsoft Research, *GraphRAG* — https://microsoft.com/en-us/research/blog/graphrag-new-tool-for-complex-data-discovery-now-on-github
- Multi-scale Hybridized Topic Modeling (NMF + BERTopic untuk transkrip wawancara) — https://arxiv.org/pdf/2211.13496
- Ekstraksi informasi dari transkrip wawancara semi-terstruktur — https://arxiv.org/pdf/2403.04819
- Graf ko-okurensi dan deteksi komunitas untuk konsep — https://arxiv.org/pdf/2402.03957
- *Using virtual edges to extract keywords from texts modeled as complex networks* — https://arxiv.org/pdf/2205.02172
- Rubrik concept map Novak, University of Waterloo — https://uwaterloo.ca/centre-for-teaching-excellence/catalogs/tip-sheets/rubric-assessing-concept-maps
- Penilaian concept map, UCD — https://www.ucd.ie/teaching/t4media/concept_maps_assessment.pdf
- *The Rise of Semantic Entity Resolution* — https://towardsdatascience.com/the-rise-of-semantic-entity-resolution/
- nodecanon (LLM hanya untuk pasangan ragu) — https://pypi.org/project/nodecanon/
- *Less is More: Denoising Knowledge Graphs For RAG* (entity resolution di graf buatan LLM) — https://arxiv.org/html/2510.14271v1
- Hu dkk., sequence-to-graph mind map, EMNLP 2021 — https://aclanthology.org/2021.emnlp-main.641
- Zhang dkk., *Coreference Graph Guidance for Mind-Map Generation*, AAAI 2024 — https://arxiv.org/abs/2312.11997
- HAMLET, pohon fakta kunci untuk evaluasi summary, EMNLP 2025 — https://aclanthology.org/anthology-files/pdf/emnlp/2025.emnlp-main.1241.pdf
- Tinjauan metrik faithfulness untuk halusinasi LLM — https://arxiv.org/pdf/2501.00269
- Ukuran sentralitas (degree, PageRank, betweenness), dokumentasi ArcGIS Pro — https://pro.arcgis.com/en/pro-app/3.4/help/data/knowledge/compute-centrality-scores-to-measure-the-importance-of-link-chart-entities.htm
- *Anisotropic Radial Layout for Visualizing Centrality and Structure in Graphs* — https://arxiv.org/pdf/1709.00804
- Issue-based information system (IBIS) — https://en.wikipedia.org/wiki/Issue-based_information_system
- *Human/AI Collective Intelligence for Deliberative Democracy* (IBIS dari transkrip rapat) — https://arxiv.org/pdf/2603.16260
- *Position: Thematic Analysis of Unstructured Clinical Transcripts with LLMs* — https://arxiv.org/html/2509.14597v2
- Analisis tematik berbantuan LLM dengan rubrik Braun & Clarke — https://arxiv.org/html/2510.18456v1
