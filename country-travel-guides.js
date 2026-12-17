// Configuration only. All guides share the AV presentation, navigation and data contract.
export const countryTravelGuides=Object.freeze({
  JP:Object.freeze({country:'JP',label:'日本',flag:'🇯🇵',folder:'jp-guide',timeZone:'Asia/Tokyo',events:true}),
  KR:Object.freeze({country:'KR',label:'韓國',flag:'🇰🇷',folder:'kr-guide',timeZone:'Asia/Seoul',events:false,
    searchHint:'搜尋小知識，例如交通卡、退稅',
    monthTopics:[['climate','氣候與溫度'],['clothing','建議穿著'],['places','當季推薦景點'],
      ['events','季節限定活動'],['holidays','重要假期與人潮'],['shopping','購物與消費'],['cautions','交通與旅遊提醒']]}),
});
