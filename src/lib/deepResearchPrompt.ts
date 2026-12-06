export const GEMINI_DEEP_RESEARCH_PROMPT = `Trendyol Süper Lig'de önümüzdeki (veya güncel) maç haftası için kapsamlı bir Deep Research analizi yap ve sonucu YALNIZCA geçerli bir JSON nesnesi olarak üret (JSON dışında hiçbir açıklama, markdown anlatımı veya ek metin yazma).

ARAŞTIRMA ADIMLARI:
1. TFF ve güncel spor kaynaklarından haftanın tüm (9) Trendyol Süper Lig maç fikstürünü, tarih/saatini, takımların son 5 maç formunu, iç/dış saha performansını, beklenen gol (xG) ve gol yeme trendlerini kontrol et.
2. Her takımın güncel sakat, kart cezalısı, milli takım/kadro dışı ve şüpheli oyuncularını doğrula.
3. TFF Fantezi Lig (TFF FL) kurallarına göre haftanın en yüksek xP potansiyelli oyuncularını çıkar:
   - Defans golü: 6 puan, Clean Sheet (gol yememe): 4 puan, Asist: 3 puan, 60+ dk: 2 puan.
   - Penaltıcılar, duran top/korner kullanıcıları ve hücumcu bekler ekstra değerlidir.
   - Aynı kulüpten en fazla 3 oyuncu seçilebilir. 100M bütçe dengesini gözet.
   - KESİN KURAL: Amedspor kulübünden veya oyuncularından ASLA bahsetme, hiçbir listeye dahil etme.

ÇIKTI JSON FORMATI (yalnızca bu şemaya uyan geçerli JSON döndür; mutlaka GÜNCEL 2026-27 kadrolarını ve aktif futbolcuları kullan, ayrılmış/emekli oyuncuları asla yazma):
{
  "gameweek": 15,
  "weekLabel": "Güncel Hafta · Deep Research Analizi",
  "matches": [
    {
      "id": "m1",
      "homeTeam": "Ev Sahibi Takım",
      "awayTeam": "Deplasman Takım",
      "kickoff": "Cumartesi 19:00",
      "predictedScore": "2 - 1",
      "predictedResult": "MS 1",
      "confidence": 78,
      "keyPick": "Öne çıkan fantezi tercihi (örn: Forvet Gol / KG Var)",
      "reasoning": "Form, xG ve sakatlık verilerine dayalı 1-2 cümlelik net tahmin gerekçesi.",
      "fdrHome": 2,
      "fdrAway": 4
    }
  ],
  "injuries": [
    {
      "playerName": "Oyuncu Adı",
      "team": "Takım Adı",
      "status": "injured",
      "note": "Kısa sakatlık/ceza durumu"
    }
  ],
  "captainCandidates": [
    {
      "playerName": "Banko Kaptan",
      "team": "Takım",
      "position": "FWD",
      "tier": "Banko",
      "opponent": "Rakip (E)",
      "xP": 9.8,
      "x2Points": 19.6,
      "x3Points": 29.4,
      "ownership": 58,
      "rationale": "Kısa kaptanlık gerekçesi."
    }
  ],
  "players": [
    {
      "name": "Oyuncu Adı",
      "team": "Takım",
      "position": "GK",
      "price": 5.5,
      "ownership": 38,
      "xP": 6.4,
      "ceilingRating": 82,
      "isPenaltyTaker": false,
      "isSetPieceTaker": false,
      "isAttackingDefender": false,
      "status": "available",
      "nextFixture": { "opponent": "Rakip", "opponentShort": "RKP", "isHome": true, "fdr": 2 },
      "reasons": ["Kısa veri temelli seçim gerekçesi"]
    }
  ],
  "tactics": {
    "balanced": {
      "name": "Dengeli & Banko",
      "summary": "Yüksek sahiplikli banko yıldızlar ve clean sheet dengesiyle puan tabanını koruyan ilk 11.",
      "formation": "4-4-2",
      "captain": "Kaptan Oyuncu Adı",
      "viceCaptain": "2. Kaptan Adı",
      "starters": [
        { "name": "Oyuncu", "team": "Takım", "position": "GK", "price": 5.5, "ownership": 40, "xP": 6.4 }
      ],
      "bench": []
    },
    "aggressive": {
      "name": "Hücum & Agresif",
      "summary": "Kolay iç saha eşleşmeli golcüler ve hücumcu beklere odaklanan yüksek tavanlı 3-4-3.",
      "formation": "3-4-3",
      "captain": "Agresif Kaptan Adı",
      "viceCaptain": "2. Kaptan Adı",
      "starters": []
    },
    "all_in": {
      "name": "Sürpriz & Differential",
      "summary": "Düşük sahiplikli patlayıcı isimler ve şablon kıran cesur kaptanla fark kapatan 3-5-2.",
      "formation": "3-5-2",
      "captain": "Sürpriz Kaptan Adı",
      "viceCaptain": "2. Kaptan Adı",
      "starters": []
    }
  }
}

ÖNEMLİ KURALLAR:
- "matches" dizisinde haftanın TÜM 9 Süper Lig maçı yer almalıdır.
- "players" dizisinde en az 28–36 elit ve bütçe dostu oyuncu (GK, DEF, MID, FWD) yer almalıdır.
- "tactics" içindeki balanced, aggressive ve all_in kadrolarının her birinde TAM OLARAK 11 adet "starters" oyuncusu (1 GK + formasyona uygun DEF/MID/FWD, kulüp başına maks 3 oyuncu) ve birbirinden FARKLI taktiksel tercihler bulunmalıdır.
- "status" yalnızca "available", "doubtful", "injured" veya "suspended" olabilir.
- "position" yalnızca "GK", "DEF", "MID" veya "FWD" olabilir.`;

export const SAMPLE_DEEP_RESEARCH_JSON = `{
  "gameweek": 15,
  "weekLabel": "15. Hafta · Örnek Deep Research Seti",
  "matches": [
    {
      "id": "m1",
      "homeTeam": "Galatasaray",
      "awayTeam": "Kasımpaşa",
      "kickoff": "Cumartesi 19:00",
      "predictedScore": "3 - 0",
      "predictedResult": "MS 1",
      "confidence": 86,
      "keyPick": "Osimhen Gol + GS Clean Sheet",
      "reasoning": "RAMS Park'ta yüksek xG üretimi ve rakibin savunma zaafları net ev sahibi galibiyetine işaret ediyor.",
      "fdrHome": 1,
      "fdrAway": 5
    },
    {
      "id": "m2",
      "homeTeam": "Fenerbahçe",
      "awayTeam": "Eyüpspor",
      "kickoff": "Pazar 19:00",
      "predictedScore": "2 - 0",
      "predictedResult": "MS 1",
      "confidence": 81,
      "keyPick": "En-Nesyri Gol / FB 2+ Gol",
      "reasoning": "Kadıköy'de baskılı başlangıç yapan Fenerbahçe, duran top ve kanat ortalarıyla üstünlük kurar.",
      "fdrHome": 2,
      "fdrAway": 5
    },
    {
      "id": "m3",
      "homeTeam": "Beşiktaş",
      "awayTeam": "Antalyaspor",
      "kickoff": "Cumartesi 16:00",
      "predictedScore": "2 - 1",
      "predictedResult": "MS 1",
      "confidence": 74,
      "keyPick": "Rafa Silva Skor Katkısı",
      "reasoning": "İç sahada topa sahip olma üstünlüğüyle Beşiktaş bir adım önde; Antalyaspor geçiş hücumu arayacaktır.",
      "fdrHome": 2,
      "fdrAway": 4
    },
    {
      "id": "m4",
      "homeTeam": "Trabzonspor",
      "awayTeam": "Konyaspor",
      "kickoff": "Pazar 16:00",
      "predictedScore": "2 - 0",
      "predictedResult": "MS 1",
      "confidence": 76,
      "keyPick": "Banza Gol / TS Savunma",
      "reasoning": "Papara Park'ta üretkenliği artan Trabzonspor, düşük tempolu rakibi karşısında gol yemeden kazanabilir.",
      "fdrHome": 2,
      "fdrAway": 4
    },
    {
      "id": "m5",
      "homeTeam": "Samsunspor",
      "awayTeam": "Alanyaspor",
      "kickoff": "Pazartesi 20:00",
      "predictedScore": "2 - 1",
      "predictedResult": "MS 1",
      "confidence": 68,
      "keyPick": "Holse Asist / MS 1",
      "reasoning": "Samsunspor iç saha presiyle öne çıkıyor; Alanyaspor deplasmanda savunma arkası boşluk bırakıyor.",
      "fdrHome": 2,
      "fdrAway": 4
    },
    {
      "id": "m6",
      "homeTeam": "Göztepe",
      "awayTeam": "Başakşehir",
      "kickoff": "Pazar 13:30",
      "predictedScore": "1 - 1",
      "predictedResult": "MS X",
      "confidence": 58,
      "keyPick": "KG Var / Romulo Tehlikesi",
      "reasoning": "Gürsel Aksel'de yüksek tempo bekleniyor; iki takımın da gol bulacağı dengeli bir maç.",
      "fdrHome": 3,
      "fdrAway": 3
    },
    {
      "id": "m7",
      "homeTeam": "Gaziantep FK",
      "awayTeam": "Rizespor",
      "kickoff": "Cumartesi 13:30",
      "predictedScore": "1 - 0",
      "predictedResult": "MS 1",
      "confidence": 61,
      "keyPick": "2.5 Alt / Ev Sahibi Yenilmez",
      "reasoning": "Orta saha mücadelesi şeklinde geçecek maçta ev sahibi saha avantajıyla tek farklı sonuca yakın.",
      "fdrHome": 2,
      "fdrAway": 3
    },
    {
      "id": "m8",
      "homeTeam": "Kayserispor",
      "awayTeam": "Bodrum FK",
      "kickoff": "Cuma 20:00",
      "predictedScore": "1 - 1",
      "predictedResult": "MS X",
      "confidence": 56,
      "keyPick": "Düşük Skorlu Beraberlik",
      "reasoning": "İki takım da kaybetmeme odaklı oynuyor; duran toplar skoru belirleyebilir.",
      "fdrHome": 2,
      "fdrAway": 3
    },
    {
      "id": "m9",
      "homeTeam": "Hatayspor",
      "awayTeam": "Sivasspor",
      "kickoff": "Pazar 13:30",
      "predictedScore": "1 - 2",
      "predictedResult": "MS 2",
      "confidence": 63,
      "keyPick": "Manaj Skor Katkısı",
      "reasoning": "Sivasspor'un tecrübeli hücum hattı Hatayspor savunmasına karşı deplasmanda skor üretebilir.",
      "fdrHome": 4,
      "fdrAway": 2
    }
  ],
  "injuries": [
    {
      "playerName": "Mauro Icardi",
      "team": "Galatasaray",
      "status": "injured",
      "note": "Uzun süreli sakat — kadro dışı"
    },
    {
      "playerName": "Jayden Oosterwolde",
      "team": "Fenerbahçe",
      "status": "injured",
      "note": "Sakat — forma giyemeyecek"
    },
    {
      "playerName": "Gabriel Paulista",
      "team": "Beşiktaş",
      "status": "doubtful",
      "note": "Hafif adale ağrısı, maç saati netleşecek"
    }
  ],
  "captainCandidates": [
    {
      "playerName": "Victor Osimhen",
      "team": "Galatasaray",
      "position": "FWD",
      "tier": "Banko",
      "opponent": "Kasımpaşa (E)",
      "xP": 10.6,
      "x2Points": 21.2,
      "x3Points": 31.8,
      "ownership": 64,
      "rationale": "İç sahada FDR 1 eşleşme, yüksek xG hacmi ve ceza sahası hakimiyetiyle haftanın en güvenli kaptanı."
    },
    {
      "playerName": "Dušan Tadić",
      "team": "Fenerbahçe",
      "position": "MID",
      "tier": "Dengeli",
      "opponent": "Eyüpspor (E)",
      "xP": 9.3,
      "x2Points": 18.6,
      "x3Points": 27.9,
      "ownership": 42,
      "rationale": "Penaltı ve duran top sorumluluğuyla hem gol hem asist tabanı çok güçlü."
    },
    {
      "playerName": "Carlo Holse",
      "team": "Samsunspor",
      "position": "MID",
      "tier": "Sürpriz",
      "opponent": "Alanyaspor (E)",
      "xP": 8.4,
      "x2Points": 16.8,
      "x3Points": 25.2,
      "ownership": 14,
      "rationale": "%14 sahiplikle iç sahada çift haneli puan tavanı arayan differential kaptan."
    }
  ],
  "players": [
    { "name": "Fernando Muslera", "team": "Galatasaray", "position": "GK", "price": 5.5, "ownership": 46, "xP": 6.4, "ceilingRating": 80, "status": "available", "reasons": ["İç sahada %54 Clean Sheet ihtimali"] },
    { "name": "Uğurcan Çakır", "team": "Trabzonspor", "position": "GK", "price": 5.0, "ownership": 28, "xP": 6.1, "ceilingRating": 82, "status": "available", "reasons": ["Yüksek kurtarış + CS potansiyeli"] },
    { "name": "Okan Kocuk", "team": "Samsunspor", "position": "GK", "price": 4.5, "ownership": 12, "xP": 5.5, "ceilingRating": 76, "status": "available", "reasons": ["Bütçe dostu iç saha kalecisi"] },
    { "name": "Davinson Sánchez", "team": "Galatasaray", "position": "DEF", "price": 6.0, "ownership": 48, "xP": 6.9, "ceilingRating": 85, "isAttackingDefender": true, "status": "available", "reasons": ["Duran top kafa golü (6p) + CS (4p)"] },
    { "name": "Ferdi Kadıoğlu", "team": "Fenerbahçe", "position": "DEF", "price": 6.0, "ownership": 36, "xP": 6.5, "ceilingRating": 84, "isAttackingDefender": true, "status": "available", "reasons": ["Yüksek ileri çıkış ve asist tehdidi"] },
    { "name": "Mert Müldür", "team": "Fenerbahçe", "position": "DEF", "price": 5.0, "ownership": 18, "xP": 5.8, "ceilingRating": 79, "isAttackingDefender": true, "status": "available", "reasons": ["İç sahada ekonomik savunma kilidi"] },
    { "name": "Jonas Svensson", "team": "Beşiktaş", "position": "DEF", "price": 5.0, "ownership": 21, "xP": 5.7, "ceilingRating": 77, "isAttackingDefender": true, "status": "available", "reasons": ["Sağ kanat bindirmeleri + iç saha"] },
    { "name": "Pedro Malheiro", "team": "Trabzonspor", "position": "DEF", "price": 5.2, "ownership": 16, "xP": 6.2, "ceilingRating": 83, "isAttackingDefender": true, "status": "available", "reasons": ["Ofansif bek profili, şut ve orta hacmi yüksek"] },
    { "name": "Zeki Yavru", "team": "Samsunspor", "position": "DEF", "price": 4.4, "ownership": 9, "xP": 5.6, "ceilingRating": 80, "isSetPieceTaker": true, "isAttackingDefender": true, "status": "available", "reasons": ["Duran topları kullanıyor (%9 sahiplik)"] },
    { "name": "Eren Elmalı", "team": "Trabzonspor", "position": "DEF", "price": 4.8, "ownership": 13, "xP": 5.5, "ceilingRating": 76, "isAttackingDefender": true, "status": "available", "reasons": ["Uygun maliyetli iç saha CS adayı"] },
    { "name": "Gabriel Sara", "team": "Galatasaray", "position": "MID", "price": 7.5, "ownership": 44, "xP": 8.4, "ceilingRating": 88, "isSetPieceTaker": true, "status": "available", "reasons": ["Korner ve serbest vuruşlarla yüksek asist tavanı"] },
    { "name": "Barış Alper Yılmaz", "team": "Galatasaray", "position": "MID", "price": 7.8, "ownership": 38, "xP": 8.2, "ceilingRating": 89, "status": "available", "reasons": ["Ceza sahası içi koşuları ve bitiricilik"] },
    { "name": "Dušan Tadić", "team": "Fenerbahçe", "position": "MID", "price": 8.5, "ownership": 42, "xP": 9.3, "ceilingRating": 91, "isPenaltyTaker": true, "isSetPieceTaker": true, "status": "available", "reasons": ["Penaltı + duran top lideri"] },
    { "name": "Sebastian Szymański", "team": "Fenerbahçe", "position": "MID", "price": 7.2, "ownership": 22, "xP": 7.4, "ceilingRating": 85, "isSetPieceTaker": true, "status": "available", "reasons": ["Ceza yayı şutları ve kilit paslar"] },
    { "name": "Rafa Silva", "team": "Beşiktaş", "position": "MID", "price": 8.2, "ownership": 45, "xP": 8.5, "ceilingRating": 90, "status": "available", "reasons": ["Beşiktaş hücumlarının merkez noktası"] },
    { "name": "Gedson Fernandes", "team": "Beşiktaş", "position": "MID", "price": 6.5, "ownership": 14, "xP": 7.1, "ceilingRating": 84, "status": "available", "reasons": ["Ceza sahası sürpriz koşuları (%14 sahiplik)"] },
    { "name": "Edin Višća", "team": "Trabzonspor", "position": "MID", "price": 6.8, "ownership": 19, "xP": 7.5, "ceilingRating": 84, "isSetPieceTaker": true, "status": "available", "reasons": ["Duran toplar ve yüksek asist beklentisi"] },
    { "name": "Carlo Holse", "team": "Samsunspor", "position": "MID", "price": 6.0, "ownership": 14, "xP": 8.4, "ceilingRating": 88, "status": "available", "reasons": ["Düşük sahiplikli yüksek xG orta sahası"] },
    { "name": "Alexandru Maxim", "team": "Gaziantep FK", "position": "MID", "price": 5.6, "ownership": 8, "xP": 6.9, "ceilingRating": 82, "isPenaltyTaker": true, "isSetPieceTaker": true, "status": "available", "reasons": ["Penaltıcı + duran top kullanıcısı"] },
    { "name": "Victor Osimhen", "team": "Galatasaray", "position": "FWD", "price": 11.0, "ownership": 64, "xP": 10.6, "ceilingRating": 97, "isPenaltyTaker": true, "status": "available", "reasons": ["FDR 1 iç saha maçında ligin en yüksek xG'si"] },
    { "name": "Youssef En-Nesyri", "team": "Fenerbahçe", "position": "FWD", "price": 8.8, "ownership": 31, "xP": 8.6, "ceilingRating": 90, "status": "available", "reasons": ["Hava toplarında ve kale önünde etkili"] },
    { "name": "Ciro Immobile", "team": "Beşiktaş", "position": "FWD", "price": 9.0, "ownership": 35, "xP": 8.1, "ceilingRating": 88, "isPenaltyTaker": true, "status": "available", "reasons": ["Takımın birinci penaltıcısı"] },
    { "name": "Simon Banza", "team": "Trabzonspor", "position": "FWD", "price": 8.0, "ownership": 24, "xP": 8.4, "ceilingRating": 89, "isPenaltyTaker": true, "status": "available", "reasons": ["Penaltı + iç saha gol beklentisi yüksek"] },
    { "name": "Rômulo", "team": "Göztepe", "position": "FWD", "price": 6.2, "ownership": 11, "xP": 7.6, "ceilingRating": 86, "isPenaltyTaker": true, "status": "available", "reasons": ["Penaltıcı ve düşük sahiplikli sürpriz forvet"] },
    { "name": "Rey Manaj", "team": "Sivasspor", "position": "FWD", "price": 6.4, "ownership": 10, "xP": 7.4, "ceilingRating": 85, "isPenaltyTaker": true, "status": "available", "reasons": ["Hatayspor savunmasına karşı penaltı avantajı"] }
  ],
  "tactics": {
    "balanced": {
      "name": "Dengeli & Banko",
      "summary": "Yüksek sahiplikli yıldızlar, güçlü iç saha savunma tabanı ve en güvenli kaptan Osimhen üzerine kurulu 4-4-2.",
      "formation": "4-4-2",
      "captain": "Victor Osimhen",
      "viceCaptain": "Dušan Tadić",
      "starters": [
        { "name": "Fernando Muslera", "team": "Galatasaray", "position": "GK", "price": 5.5, "ownership": 46, "xP": 6.4 },
        { "name": "Davinson Sánchez", "team": "Galatasaray", "position": "DEF", "price": 6.0, "ownership": 48, "xP": 6.9 },
        { "name": "Ferdi Kadıoğlu", "team": "Fenerbahçe", "position": "DEF", "price": 6.0, "ownership": 36, "xP": 6.5 },
        { "name": "Jonas Svensson", "team": "Beşiktaş", "position": "DEF", "price": 5.0, "ownership": 21, "xP": 5.7 },
        { "name": "Eren Elmalı", "team": "Trabzonspor", "position": "DEF", "price": 4.8, "ownership": 13, "xP": 5.5 },
        { "name": "Dušan Tadić", "team": "Fenerbahçe", "position": "MID", "price": 8.5, "ownership": 42, "xP": 9.3, "isPenaltyTaker": true, "isSetPieceTaker": true },
        { "name": "Rafa Silva", "team": "Beşiktaş", "position": "MID", "price": 8.2, "ownership": 45, "xP": 8.5 },
        { "name": "Gabriel Sara", "team": "Galatasaray", "position": "MID", "price": 7.5, "ownership": 44, "xP": 8.4, "isSetPieceTaker": true },
        { "name": "Edin Višća", "team": "Trabzonspor", "position": "MID", "price": 6.8, "ownership": 19, "xP": 7.5, "isSetPieceTaker": true },
        { "name": "Victor Osimhen", "team": "Galatasaray", "position": "FWD", "price": 11.0, "ownership": 64, "xP": 10.6, "isPenaltyTaker": true },
        { "name": "Ciro Immobile", "team": "Beşiktaş", "position": "FWD", "price": 9.0, "ownership": 35, "xP": 8.1, "isPenaltyTaker": true }
      ]
    },
    "aggressive": {
      "name": "Hücum & Agresif",
      "summary": "3 forvetli 3-4-3 dizilişi, ofansif bekler ve iç saha gol tavanı en yüksek hücumcularla maksimum xP hedefler.",
      "formation": "3-4-3",
      "captain": "Dušan Tadić",
      "viceCaptain": "Victor Osimhen",
      "starters": [
        { "name": "Uğurcan Çakır", "team": "Trabzonspor", "position": "GK", "price": 5.0, "ownership": 28, "xP": 6.1 },
        { "name": "Davinson Sánchez", "team": "Galatasaray", "position": "DEF", "price": 6.0, "ownership": 48, "xP": 6.9, "isAttackingDefender": true },
        { "name": "Pedro Malheiro", "team": "Trabzonspor", "position": "DEF", "price": 5.2, "ownership": 16, "xP": 6.2, "isAttackingDefender": true },
        { "name": "Zeki Yavru", "team": "Samsunspor", "position": "DEF", "price": 4.4, "ownership": 9, "xP": 5.6, "isSetPieceTaker": true, "isAttackingDefender": true },
        { "name": "Dušan Tadić", "team": "Fenerbahçe", "position": "MID", "price": 8.5, "ownership": 42, "xP": 9.3, "isPenaltyTaker": true, "isSetPieceTaker": true },
        { "name": "Barış Alper Yılmaz", "team": "Galatasaray", "position": "MID", "price": 7.8, "ownership": 38, "xP": 8.2 },
        { "name": "Rafa Silva", "team": "Beşiktaş", "position": "MID", "price": 8.2, "ownership": 45, "xP": 8.5 },
        { "name": "Carlo Holse", "team": "Samsunspor", "position": "MID", "price": 6.0, "ownership": 14, "xP": 8.4 },
        { "name": "Victor Osimhen", "team": "Galatasaray", "position": "FWD", "price": 11.0, "ownership": 64, "xP": 10.6, "isPenaltyTaker": true },
        { "name": "Youssef En-Nesyri", "team": "Fenerbahçe", "position": "FWD", "price": 8.8, "ownership": 31, "xP": 8.6 },
        { "name": "Simon Banza", "team": "Trabzonspor", "position": "FWD", "price": 8.0, "ownership": 24, "xP": 8.4, "isPenaltyTaker": true }
      ]
    },
    "all_in": {
      "name": "Sürpriz & Differential",
      "summary": "Şablon yıldızlar yerine %8-24 sahiplikli duran top ve penaltı silahlarını seçen, Carlo Holse kaptanlı cesur 3-5-2.",
      "formation": "3-5-2",
      "captain": "Carlo Holse",
      "viceCaptain": "Simon Banza",
      "starters": [
        { "name": "Okan Kocuk", "team": "Samsunspor", "position": "GK", "price": 4.5, "ownership": 12, "xP": 5.5 },
        { "name": "Pedro Malheiro", "team": "Trabzonspor", "position": "DEF", "price": 5.2, "ownership": 16, "xP": 6.2, "isAttackingDefender": true },
        { "name": "Zeki Yavru", "team": "Samsunspor", "position": "DEF", "price": 4.4, "ownership": 9, "xP": 5.6, "isSetPieceTaker": true, "isAttackingDefender": true },
        { "name": "Mert Müldür", "team": "Fenerbahçe", "position": "DEF", "price": 5.0, "ownership": 18, "xP": 5.8, "isAttackingDefender": true },
        { "name": "Carlo Holse", "team": "Samsunspor", "position": "MID", "price": 6.0, "ownership": 14, "xP": 8.4 },
        { "name": "Gedson Fernandes", "team": "Beşiktaş", "position": "MID", "price": 6.5, "ownership": 14, "xP": 7.1 },
        { "name": "Sebastian Szymański", "team": "Fenerbahçe", "position": "MID", "price": 7.2, "ownership": 22, "xP": 7.4, "isSetPieceTaker": true },
        { "name": "Edin Višća", "team": "Trabzonspor", "position": "MID", "price": 6.8, "ownership": 19, "xP": 7.5, "isSetPieceTaker": true },
        { "name": "Alexandru Maxim", "team": "Gaziantep FK", "position": "MID", "price": 5.6, "ownership": 8, "xP": 6.9, "isPenaltyTaker": true, "isSetPieceTaker": true },
        { "name": "Simon Banza", "team": "Trabzonspor", "position": "FWD", "price": 8.0, "ownership": 24, "xP": 8.4, "isPenaltyTaker": true },
        { "name": "Rômulo", "team": "Göztepe", "position": "FWD", "price": 6.2, "ownership": 11, "xP": 7.6, "isPenaltyTaker": true }
      ]
    }
  }
}`;
