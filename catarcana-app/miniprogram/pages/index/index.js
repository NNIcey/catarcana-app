const app = getApp();

Page({
  data: {
    h5Url: ""
  },
  onLoad() {
    const base = (app.globalData && app.globalData.h5BaseUrl) || "";
    const u = String(base).trim();
    this.setData({ h5Url: u });
  }
});
