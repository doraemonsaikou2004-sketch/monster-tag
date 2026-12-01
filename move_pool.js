// ============================================================
// モンスタータッグ Web版 — 技おぼえアイテム用 追加技プール
// タイプ別に6技ずつ。各技の形式:
//   damage: { name, kind:'damage', power }
//   status: { name, kind:'status', effect:'どく'|'やけど'|'まひ'|'こおり'|'ねむり'|'こんらん'|'のろい'|'やどりぎ' }
//   stat:   { name, kind:'stat', stat:'atk'|'def'|'spd', dir:'up'|'down', target:'self'|'foe' }
// 新状態異常（こんらん・のろい・やどりぎ）と能力アップ/ダウンを含む構成。
// ============================================================
const MOVE_POOL = {
  '火': [
    { name:'烈火の舞', kind:'damage', power:95 },
    { name:'火炎旋風', kind:'damage', power:110 },
    { name:'焦がし煙', kind:'status', effect:'やけど' },
    { name:'呪いの業火', kind:'status', effect:'のろい' },
    { name:'鼓舞の炎', kind:'stat', stat:'atk', dir:'up', target:'self' },
    { name:'目くらましの煙', kind:'stat', stat:'spd', dir:'down', target:'foe' },
    { name:'闘志爆発', kind:'stat', stat:'atk', dir:'up', target:'self', amount:2 },
    { name:'威圧の咆哮', kind:'stat', stat:'atk', dir:'down', target:'foe', amount:2 },
    { name:'溶岩バースト', kind:'damage', power:120 },
    { name:'熱風プレス', kind:'damage', power:70, effect:'やけど' },
    { name:'眠りの灰', kind:'status', effect:'ねむり' },
    { name:'炎のガード', kind:'stat', stat:'def', dir:'up', target:'self' },
    { name:'オーバーヒート', kind:'damage', power:150, rider:{ target:'self', stat:'atk', dir:'down', amount:2 } }
  ],
  '水': [
    { name:'激流アタック', kind:'damage', power:90 },
    { name:'深海の圧力', kind:'damage', power:105 },
    { name:'生命の雫', kind:'status', effect:'やどりぎ' },
    { name:'凍てつく霧', kind:'status', effect:'こおり' },
    { name:'潮流ガード', kind:'stat', stat:'def', dir:'up', target:'self' },
    { name:'冷水シャワー', kind:'stat', stat:'atk', dir:'down', target:'foe' },
    { name:'深海の闘志', kind:'stat', stat:'atk', dir:'up', target:'self', amount:2 },
    { name:'渦巻く重圧', kind:'stat', stat:'def', dir:'down', target:'foe', amount:2 },
    { name:'津波クラッシュ', kind:'damage', power:120 },
    { name:'凍てつく波', kind:'damage', power:80, effect:'こおり' },
    { name:'眠りの泡', kind:'status', effect:'ねむり' },
    { name:'アクアステップ', kind:'stat', stat:'spd', dir:'up', target:'self' },
    { name:'ハイドロバースト', kind:'damage', power:140, rider:{ target:'self', stat:'atk', dir:'down', amount:1 } }
  ],
  '草': [
    { name:'大樹の鞭', kind:'damage', power:90 },
    { name:'棘の嵐', kind:'damage', power:100 },
    { name:'やどりぎの種', kind:'status', effect:'やどりぎ' },
    { name:'眠りの花粉', kind:'status', effect:'ねむり' },
    { name:'毒の蔦', kind:'status', effect:'どく' },
    { name:'光合成', kind:'stat', stat:'def', dir:'up', target:'self' },
    { name:'森の闘志', kind:'stat', stat:'atk', dir:'up', target:'self', amount:2 },
    { name:'蔦の重縛', kind:'stat', stat:'spd', dir:'down', target:'foe', amount:2 },
    { name:'巨木の怒り', kind:'damage', power:120 },
    { name:'種爆弾', kind:'damage', power:85, effect:'どく' },
    { name:'毒の花粉', kind:'status', effect:'どく' },
    { name:'大樹の守り', kind:'stat', stat:'def', dir:'up', target:'self', amount:2 },
    { name:'リーフストーム', kind:'damage', power:140, rider:{ target:'self', stat:'atk', dir:'down', amount:2 } }
  ],
  '電気': [
    { name:'雷鳴クラッシュ', kind:'damage', power:95 },
    { name:'プラズマボール', kind:'damage', power:110 },
    { name:'しびれ電波', kind:'status', effect:'まひ' },
    { name:'混乱電波', kind:'status', effect:'こんらん' },
    { name:'チャージ', kind:'stat', stat:'atk', dir:'up', target:'self' },
    { name:'電磁ジャミング', kind:'stat', stat:'spd', dir:'down', target:'foe' },
    { name:'超電圧ブースト', kind:'stat', stat:'atk', dir:'up', target:'self', amount:2 },
    { name:'磁力クラッシュ', kind:'stat', stat:'def', dir:'down', target:'foe', amount:2 },
    { name:'ギガボルト', kind:'damage', power:120 },
    { name:'プラズマバースト', kind:'damage', power:85, effect:'まひ' },
    { name:'混乱ビーム', kind:'status', effect:'こんらん' },
    { name:'電磁シールド', kind:'stat', stat:'def', dir:'up', target:'self' },
    { name:'ボルトフォール', kind:'damage', power:145, rider:{ target:'self', stat:'def', dir:'down', amount:1 } }
  ],
  '氷': [
    { name:'氷結ブレード', kind:'damage', power:95 },
    { name:'吹雪の渦', kind:'damage', power:105 },
    { name:'凍れる吐息', kind:'status', effect:'こおり' },
    { name:'呪いの吹雪', kind:'status', effect:'のろい' },
    { name:'氷の鎧', kind:'stat', stat:'def', dir:'up', target:'self' },
    { name:'極寒の風', kind:'stat', stat:'def', dir:'down', target:'foe' },
    { name:'氷結の闘志', kind:'stat', stat:'atk', dir:'up', target:'self', amount:2 },
    { name:'脆化の吹雪', kind:'stat', stat:'def', dir:'down', target:'foe', amount:2 },
    { name:'零下の審判', kind:'damage', power:120 },
    { name:'ダイヤモンドダスト', kind:'damage', power:80, effect:'こおり' },
    { name:'眠りの粉雪', kind:'status', effect:'ねむり' },
    { name:'氷結バリア', kind:'stat', stat:'def', dir:'up', target:'self', amount:2 },
    { name:'ブリザードキャノン', kind:'damage', power:140, rider:{ target:'self', stat:'spd', dir:'down', amount:1 } }
  ],
  '岩': [
    { name:'岩石ブレイク', kind:'damage', power:100 },
    { name:'地割れ', kind:'damage', power:115 },
    { name:'砂嵐', kind:'status', effect:'こんらん' },
    { name:'呪いの石碑', kind:'status', effect:'のろい' },
    { name:'岩の構え', kind:'stat', stat:'def', dir:'up', target:'self' },
    { name:'重力プレス', kind:'stat', stat:'spd', dir:'down', target:'foe' },
    { name:'巨岩の闘志', kind:'stat', stat:'atk', dir:'up', target:'self', amount:2 },
    { name:'重圧粉砕', kind:'stat', stat:'atk', dir:'down', target:'foe', amount:2 },
    { name:'隕石落とし', kind:'damage', power:120 },
    { name:'ロックブラスト', kind:'damage', power:85, effect:'こんらん' },
    { name:'砂嵐の呪い', kind:'status', effect:'のろい' },
    { name:'地殻シールド', kind:'stat', stat:'def', dir:'up', target:'self' },
    { name:'グランドクラッシュ', kind:'damage', power:150, rider:{ target:'self', stat:'def', dir:'down', amount:2 } }
  ]
};
