<template>
  <div v-if="loading" class="state-screen">
    <p>載入中...</p>
  </div>

  <div v-else ref="pageRoot" class="analytics-page" :class="{ exporting }">
    <div class="page-heading">
      <p class="eyebrow">後台管理</p>
      <div class="heading-row">
        <h1>財務報表</h1>
        <p v-if="exporting" class="live-status">匯出時間　<span class="num">{{ exportStamp }}</span></p>
        <p v-else class="live-status" :class="{ offline: liveError }" role="status">
          <span class="live-dot" aria-hidden="true" />
          <template v-if="liveError">即時連線中斷，請重新整理頁面</template>
          <template v-else>即時更新　<span class="num">{{ formatClock(updatedAt) }}</span></template>
        </p>
      </div>
      <p class="period-note">{{ periodNote }}</p>
    </div>

    <div v-if="!exporting" class="filter-row">
      <label v-if="archives.length" class="compare-select">
        <span>比較</span>
        <select v-model="compareYear">
          <option v-for="item in archives" :key="item.year" :value="item.year">{{ item.year }} 年</option>
          <option :value="null">不比較</option>
        </select>
      </label>

      <div class="segmented" role="group" aria-label="比較範圍">
        <button
          v-for="option in BASIS_OPTIONS"
          :key="option.value"
          type="button"
          :class="{ active: basis === option.value }"
          :aria-pressed="basis === option.value"
          @click="basis = option.value"
        >
          {{ option.label }}
        </button>
      </div>

      <div class="filter-actions">
        <button type="button" class="btn-outline" :disabled="timelineEmpty" @click="exportPdf">
          匯出 PDF
        </button>
        <button
          type="button"
          class="btn-outline"
          :aria-expanded="importOpen"
          @click="importOpen ? closeImport() : (importOpen = true)"
        >
          {{ importOpen ? '收起匯入' : '匯入往年資料' }}
        </button>
      </div>
    </div>

    <div v-if="importOpen && !exporting" class="panel import-panel">
      <h2>匯入往年資料</h2>
      <p class="panel-copy">
        選擇往年匯出的訂單 Excel（.xlsx）。只會上傳圖表需要的欄位：下單時間、學校、年級、商品與金額；
        姓名、電話、Email、班級與座號都不會上傳。
      </p>
      <input class="file-input" type="file" accept=".xlsx,.xls" aria-label="選擇訂單 Excel" @change="onImportFile">

      <div v-if="importSummary" class="import-preview">
        <div class="import-stats">
          <div>
            <span>年度</span>
            <strong class="num">{{ importSummary.year || '—' }}</strong>
          </div>
          <div>
            <span>訂單</span>
            <strong class="num">{{ formatCount(importSummary.orderCount) }} 筆</strong>
          </div>
          <div>
            <span>營收</span>
            <strong class="num">{{ formatCurrency(importSummary.revenue) }}</strong>
          </div>
        </div>
        <div class="import-dates">
          <label>
            <span>開賣日</span>
            <input v-model="importDraft.openDate" type="date">
          </label>
          <label>
            <span>結束日</span>
            <input v-model="importDraft.closeDate" type="date">
          </label>
        </div>
        <p class="panel-copy">開賣日算第 1 天，年度取開賣日的年份。日期已依訂單時間自動帶入，可以修改。</p>
        <p v-if="importSummary.outside" class="import-note">
          有 {{ importSummary.outside }} 筆訂單不在這段期間內，圖表會把它們算在第一天或最後一天。
        </p>
        <p v-if="importSummary.skipped" class="import-note">
          有 {{ importSummary.skipped }} 筆訂單的建立時間無法辨識，不會匯入。
        </p>
        <p v-if="importSummary.replaces && !importSummary.error" class="import-note">
          已經匯入過 {{ importSummary.year }} 年的資料，這次匯入會取代它。
        </p>
        <p v-if="importSummary.error" class="import-error">{{ importSummary.error }}</p>
        <div class="import-actions">
          <button
            type="button"
            class="btn"
            :disabled="importing || !!importSummary.error"
            @click="saveImport"
          >
            {{ importing ? '匯入中...' : '確認匯入' }}
          </button>
          <button type="button" class="btn-outline" :disabled="importing" @click="closeImport">取消</button>
        </div>
      </div>
    </div>

    <div v-else-if="!archives.length && !exporting" class="panel hint-panel">
      <p class="panel-copy">
        還沒有匯入往年資料，目前只顯示今年的數據。按「匯入往年資料」選擇去年的訂單 Excel，就能逐年比較。
      </p>
    </div>

    <div class="report" :class="{ refreshing: archiveLoading }">
      <section v-if="stand.count" class="total-grid" aria-label="線上與現場合計">
        <article v-for="total in totals" :key="total.key" class="total">
          <p class="kpi-label">{{ total.label }}</p>
          <p class="kpi-value">{{ total.value }}</p>
          <div class="total-bar" aria-hidden="true">
            <span
              v-for="part in total.parts"
              :key="part.key"
              :style="{ flexGrow: part.share, background: part.color }"
            />
          </div>
          <p class="total-split">
            <span v-for="part in total.parts" :key="part.key">
              <span class="list-swatch" :style="{ background: part.color }" aria-hidden="true" />
              {{ part.label }} {{ part.value }}（{{ formatPercent(part.share) }}）
            </span>
          </p>
        </article>
      </section>

      <section class="kpi-grid" aria-label="重點指標">
        <article v-for="kpi in kpis" :key="kpi.key" class="kpi">
          <p class="kpi-label">{{ kpi.label }}</p>
          <p class="kpi-value">{{ kpi.value }}</p>
          <p v-if="hasPrevious" class="kpi-compare">
            <span v-if="kpi.change" class="kpi-change" :class="kpi.change.direction">
              <span aria-hidden="true">{{ ARROWS[kpi.change.direction] }}</span>
              <span class="sr-only">{{ CHANGE_WORDS[kpi.change.direction] }}</span>
              {{ kpi.change.text }}
            </span>
            <span v-if="kpi.progress" class="kpi-change flat">{{ kpi.progress }}</span>
            <span>{{ compareLabel }} {{ kpi.previous }}</span>
          </p>
          <p v-if="kpi.previousFull" class="kpi-note">{{ previous.year }} 年全期 {{ kpi.previousFull }}</p>
          <p v-if="kpi.note" class="kpi-note">{{ kpi.note }}</p>
        </article>
      </section>

      <section class="analytics-section">
        <div class="section-heading">
          <p class="eyebrow">時間與銷售</p>
        </div>
        <div class="stack">
          <ChartCard
            title="累積營收"
            :subtitle="report.sameTime ? `開賣後每天的累積營收，${previous.year} 年只算到同一時間` : '開賣後每天的累積營收'"
            :legend="legend"
            legend-shape="line"
            :table="cumulativeTable"
            :empty="timelineEmpty"
          >
            <LineChart
              :series="cumulativeSeries"
              label="累積營收折線圖"
              :format="formatCurrency"
              :axis-format="formatCompact"
              :x-label="dayTick"
              :tooltip-title="dayTitle"
              :x-step-offset="1"
              area
            />
          </ChartCard>

          <ChartCard
            v-for="metric in shown(METRICS, slotMetricKey)"
            :key="metric.key"
            :title="variantTitle('每日表現', metric.label)"
            :subtitle="`每天的${metric.label}`"
            :legend="legend"
            legend-shape="line"
            :table="slotTables[metric.key]"
            :empty="timelineEmpty"
          >
            <template #controls>
              <div class="segmented small" role="group" aria-label="指標">
                <button
                  v-for="option in METRICS"
                  :key="option.key"
                  type="button"
                  :class="{ active: slotMetricKey === option.key }"
                  :aria-pressed="slotMetricKey === option.key"
                  @click="slotMetricKey = option.key"
                >
                  {{ option.label }}
                </button>
              </div>
            </template>
            <LineChart
              :series="slotSeries[metric.key]"
              :label="`${metric.label}折線圖`"
              :format="metric.format"
              :axis-format="metric.axis"
              :x-label="dayTick"
              :tooltip-title="dayTitle"
              :x-step-offset="1"
              :integer="metric.key === 'orders'"
            />
          </ChartCard>

          <ChartCard
            title="下單時段"
            subtitle="各時段的訂單占比（台灣時間）"
            :legend="legend"
            :table="hourTable"
            :empty="isEmptyShares(hourRows)"
          >
            <ColumnChart
              :labels="HOUR_LABELS"
              :series="hourSeries"
              label="各時段訂單占比長條圖"
              :format="formatPercent"
              :axis-format="formatPercentTick"
              :tooltip-title="(hour) => `${hour}:00–${hour}:59`"
            />
          </ChartCard>

          <ChartCard
            v-for="view in shown(yearViews, pickedSide(rhythmYear))"
            :key="view.key"
            :title="variantTitle('下單熱力圖', hasPrevious && view.label)"
            :subtitle="`${yearPrefix(view)}各星期、各時段的訂單占比（台灣時間），可用來安排公告與社群貼文的時間`"
            :table="weekHours[view.side].table"
            :empty="weekHours[view.side].empty"
          >
            <template v-if="hasPrevious" #controls>
              <div class="segmented small" role="group" aria-label="熱力圖年度">
                <button
                  v-for="option in yearViews"
                  :key="option.key"
                  type="button"
                  :class="{ active: view.side === option.side }"
                  :aria-pressed="view.side === option.side"
                  @click="rhythmYear = option.side"
                >
                  {{ option.label }}
                </button>
              </div>
            </template>
            <HeatGrid
              :row-labels="WEEKDAY_LABELS"
              :column-labels="HOUR_LABELS"
              :values="weekHours[view.side].values"
              :fill="weekHours[view.side].fill"
              :scale="weekHours[view.side].scale"
              :label="`${view.label}各星期、各時段訂單占比熱力圖`"
              :label-width="40"
              thin-columns
              :tooltip-for="(r, c) => weekHourTooltip(view.side, r, c)"
            />
          </ChartCard>
        </div>
      </section>

      <section class="analytics-section">
        <div class="section-heading">
          <p class="eyebrow">身分與銷售</p>
          <div v-if="!exporting" class="segmented small" role="group" aria-label="身分分析指標">
            <button
              v-for="metric in METRICS"
              :key="metric.key"
              type="button"
              :class="{ active: groupMetricKey === metric.key }"
              :aria-pressed="groupMetricKey === metric.key"
              @click="groupMetricKey = metric.key"
            >
              {{ metric.label }}
            </button>
          </div>
        </div>
        <div class="card-grid">
          <template v-for="metric in shown(METRICS, groupMetricKey)" :key="metric.key">
            <ChartCard
              :title="variantTitle('各身分', metric.label)"
              :subtitle="`依訂購時選擇的學校／身分，比較${metric.label}`"
              :legend="legend"
              :table="identityTable"
              :empty="!report.identities.length"
            >
              <BarList :rows="identityRows[metric.key]" :colors="colors" :series-labels="seriesLabels" :format="metric.format" />
            </ChartCard>

            <ChartCard
              :title="variantTitle('建中學生年級', metric.label)"
              :subtitle="`學校為建國中學的訂單，依班級判斷年級，比較${metric.label}`"
              :legend="legend"
              :table="gradeTable"
              :empty="!report.grades.length"
            >
              <BarList :rows="gradeRows[metric.key]" :colors="colors" :series-labels="seriesLabels" :format="metric.format" />
              <p v-if="report.ungradedOrderIds.length && !exporting" class="chart-note">
                {{ current.year }} 年無法判斷年級的訂單（{{ report.ungradedOrderIds.length }} 筆）：
                <template v-for="(id, i) in report.ungradedOrderIds" :key="id">
                  <template v-if="i">、</template>
                  <router-link :to="{ name: 'admin-order-detail', params: { id } }" class="order-id">{{ id }}</router-link>
                </template>
              </p>
            </ChartCard>
          </template>
        </div>
      </section>

      <section class="analytics-section">
        <div class="section-heading">
          <p class="eyebrow">客單價</p>
        </div>
        <div class="card-grid">
          <ChartCard
            title="訂單金額分布"
            subtitle="各金額區間（NT$）的訂單占比"
            :legend="legend"
            :table="valueTable"
            :empty="isEmptyShares(report.values)"
          >
            <BarList :rows="valueRows" :colors="colors" :series-labels="seriesLabels" :format="formatPercent" />
          </ChartCard>

          <ChartCard
            title="每筆訂單件數"
            subtitle="一筆訂單買了幾件商品"
            :legend="legend"
            :table="unitTable"
            :empty="isEmptyShares(report.units)"
          >
            <BarList :rows="unitRows" :colors="colors" :series-labels="seriesLabels" :format="formatPercent" />
          </ChartCard>
        </div>
      </section>

      <section class="analytics-section">
        <div class="section-heading">
          <p class="eyebrow">促銷成效</p>
        </div>
        <div class="card-grid">
          <ChartCard
            title="優惠使用率"
            subtitle="使用各項優惠的訂單占比；折扣率＝折抵金額 ÷ 商品原價合計"
            :legend="legend"
            :table="promotionUsageTable"
            :empty="promotionsEmpty"
          >
            <dl class="card-stats">
              <div v-for="stat in discountStats" :key="stat.label">
                <dt>{{ stat.label }}</dt>
                <dd>
                  <span class="stat-value">{{ stat.value }}</span>
                  <span v-if="hasPrevious" class="stat-compare">{{ compareLabel }} {{ stat.previous }}</span>
                </dd>
              </div>
            </dl>
            <BarList :rows="promotionUsageRows" :colors="colors" :series-labels="seriesLabels" :format="formatPercent" />
          </ChartCard>

          <ChartCard
            v-for="metric in shown(PROMOTION_METRICS, promotionMetricKey)"
            :key="metric.key"
            :title="variantTitle('優惠與客單價', metric.label)"
            :subtitle="`使用與未使用組合優惠的訂單，比較${metric.label}`"
            :legend="legend"
            :table="promotionValueTable"
            :empty="promotionsEmpty"
          >
            <template #controls>
              <div class="segmented small" role="group" aria-label="優惠比較指標">
                <button
                  v-for="option in PROMOTION_METRICS"
                  :key="option.key"
                  type="button"
                  :class="{ active: promotionMetricKey === option.key }"
                  :aria-pressed="promotionMetricKey === option.key"
                  @click="promotionMetricKey = option.key"
                >
                  {{ option.label }}
                </button>
              </div>
            </template>
            <BarList :rows="promotionValueRows[metric.key]" :colors="colors" :series-labels="seriesLabels" :format="metric.format" />
          </ChartCard>
        </div>
      </section>

      <section class="analytics-section">
        <div class="section-heading">
          <p class="eyebrow">商品</p>
        </div>
        <div class="stack">
          <ChartCard
            title="熱銷商品"
            :subtitle="`售出件數前 ${TOP_PRODUCTS} 名，各尺寸合併計算`"
            :table="productTable"
            :empty="!report.products.current.length && !(hasPrevious && report.products.previous.length)"
          >
            <div class="product-columns">
              <div v-for="list in productLists" :key="list.label">
                <p class="list-title">
                  <span class="list-swatch" :style="{ background: list.color }" aria-hidden="true" />
                  {{ list.label }}
                </p>
                <BarList
                  v-if="list.rows.length"
                  :rows="list.rows"
                  :colors="[list.color]"
                  :series-labels="[list.label]"
                  :format="formatUnits"
                />
                <p v-else class="empty">尚無資料</p>
              </div>
            </div>
          </ChartCard>

          <ChartCard
            title="尺寸分布"
            subtitle="外套、短踢、帽踢等有尺寸的商品，各尺寸的件數占比"
            :legend="legend"
            :table="sizeTable"
            :empty="!report.sizes.length"
          >
            <ColumnChart
              :labels="report.sizes.map((row) => row.label)"
              :series="sizeSeries"
              label="各尺寸件數占比長條圖"
              :format="formatPercent"
              :axis-format="formatPercentTick"
              :tooltip-title="(i) => `尺寸 ${report.sizes[i].label}`"
            />
          </ChartCard>

          <ChartCard
            v-for="dimension in shown(MIX_DIMENSIONS, mixDimensionKey)"
            :key="dimension.key"
            :title="variantTitle('客群商品偏好', dimension.label)"
            :subtitle="`${dimension.subtitle}買的商品類別，占該客群售出件數的比例`"
            :legend="mixLegend"
            :table="mixViews[dimension.key].table"
            :empty="mixViews[dimension.key].empty"
          >
            <template #controls>
              <div class="segmented small" role="group" aria-label="客群">
                <button
                  v-for="option in MIX_DIMENSIONS"
                  :key="option.key"
                  type="button"
                  :class="{ active: mixDimensionKey === option.key }"
                  :aria-pressed="mixDimensionKey === option.key"
                  @click="mixDimensionKey = option.key"
                >
                  {{ option.label }}
                </button>
              </div>
            </template>
            <StackedBars
              :rows="mixViews[dimension.key].rows"
              :colors="mixColors"
              :label="`${dimension.subtitle}商品類別占比堆疊長條圖`"
              :describe="(segment) => `${formatPercent(segment.share)}（${formatCount(segment.count)} 件）`"
            />
          </ChartCard>
        </div>
      </section>

      <section class="analytics-section">
        <div class="section-heading">
          <p class="eyebrow">購物籃分析</p>
        </div>
        <div class="card-grid">
          <ChartCard
            title="商品滲透率"
            subtitle="含有該類商品的訂單占全部訂單的比例"
            :legend="legend"
            :table="penetrationTable"
            :empty="isEmptyShares(report.basket.products)"
          >
            <BarList :rows="penetrationRows" :colors="colors" :series-labels="seriesLabels" :format="formatPercent" />
          </ChartCard>

          <ChartCard
            v-for="pair in shown(pairViews, `${pairMetricKey}:${pickedSide(basketYear)}`)"
            :key="pair.key"
            :title="variantTitle('交叉購買', pair.metric.label, hasPrevious && pair.view.label)"
            :subtitle="`${yearPrefix(pair.view)}${pair.metric.subtitle}`"
            :table="pair.table"
            :empty="pair.empty"
          >
            <template #controls>
              <div class="control-row">
                <div class="segmented small" role="group" aria-label="交叉購買指標">
                  <button
                    v-for="option in PAIR_METRICS"
                    :key="option.key"
                    type="button"
                    :class="{ active: pair.metric.key === option.key }"
                    :aria-pressed="pair.metric.key === option.key"
                    @click="pairMetricKey = option.key"
                  >
                    {{ option.label }}
                  </button>
                </div>
                <div v-if="hasPrevious" class="segmented small" role="group" aria-label="交叉購買年度">
                  <button
                    v-for="option in yearViews"
                    :key="option.key"
                    type="button"
                    :class="{ active: pair.view.side === option.side }"
                    :aria-pressed="pair.view.side === option.side"
                    @click="basketYear = option.side"
                  >
                    {{ option.label }}
                  </button>
                </div>
              </div>
            </template>
            <HeatGrid
              :row-labels="pair.labels"
              :column-labels="pair.labels"
              :values="pair.values"
              :fill="pair.fill"
              :scale="pair.scale"
              :label="`${pair.view.label}商品類別${pair.metric.label}熱力圖`"
              :cell-format="pair.metric.cell"
              :cell-height="36"
              :label-width="76"
              :tooltip-for="(r, c) => pairTooltip(pair, r, c)"
            />
          </ChartCard>
        </div>
      </section>

      <section class="analytics-section">
        <div class="section-heading">
          <p class="eyebrow">校慶現場銷售</p>
        </div>

        <div v-if="standLoading || standError || !stand.count" class="panel hint-panel">
          <p class="panel-copy">
            <template v-if="standLoading">載入中...</template>
            <template v-else-if="standError">無法讀取校慶現場銷售，請重新整理頁面。</template>
            <template v-else>{{ current.year }} 年還沒有現場銷售紀錄。在「校慶銷售登記」登記後，這裡會即時更新。</template>
          </p>
        </div>

        <template v-else>
          <div class="kpi-grid stand-kpis" aria-label="現場銷售重點指標">
            <article v-for="kpi in standKpis" :key="kpi.key" class="kpi">
              <p class="kpi-label">{{ kpi.label }}</p>
              <p class="kpi-value">{{ kpi.value }}</p>
              <p v-if="kpi.note" class="kpi-note">{{ kpi.note }}</p>
            </article>
          </div>

          <div class="stack">
            <div class="card-grid">
              <ChartCard
                title="每日營收"
                subtitle="依銷售日期，補登的銷售算在銷售當天"
                :table="standDayTable"
              >
                <BarList :rows="standDayRows" :colors="[STAND_COLOR]" :series-labels="['現場']" :format="formatCurrency" />
              </ChartCard>

              <ChartCard
                title="現場熱銷商品"
                subtitle="售出件數，各尺寸合併計算"
                :table="standProductTable"
              >
                <BarList :rows="standProductRows" :colors="[STAND_COLOR]" :series-labels="['現場']" :format="formatUnits" />
              </ChartCard>
            </div>

            <ChartCard
              title="銷售時段"
              subtitle="各時段的銷售筆數占比，依登記時間（台灣時間），可用來安排攤位人力"
              :table="standHourTable"
              :empty="!stand.hours.length"
              empty-text="都是補登的銷售，沒有登記時間"
            >
              <ColumnChart
                :labels="stand.hours.map((row) => String(row.hour))"
                :series="standHourSeries"
                label="現場各時段銷售筆數占比長條圖"
                :format="formatPercent"
                :axis-format="formatPercentTick"
                :tooltip-title="(i) => `${stand.hours[i].hour}:00–${stand.hours[i].hour}:59`"
              />
              <p v-if="stand.untimed" class="chart-note">
                另有 {{ stand.untimed }} 筆是隔天以後補登的，沒有銷售時間，不列入。
              </p>
            </ChartCard>
          </div>
        </template>
      </section>

      <section v-if="stand.count" class="analytics-section">
        <div class="section-heading">
          <p class="eyebrow">線上與現場比較</p>
        </div>
        <div class="stack">
          <ChartCard
            title="通路占比"
            subtitle="今年線上訂單與現場銷售，各占合計的比例"
            :legend="CHANNELS"
            :table="channelTable"
          >
            <StackedBars
              :rows="channelRows"
              :colors="CHANNEL_COLOR_OF"
              label="線上與現場營收、件數、筆數占比堆疊長條圖"
              :describe="(segment) => `${formatPercent(segment.share)}（${segment.value}）`"
            />
          </ChartCard>

          <div class="card-grid">
            <ChartCard
              title="商品組合"
              subtitle="各商品占該通路售出件數的比例，各尺寸合併計算"
              :legend="CHANNELS"
              :table="mixTable"
            >
              <BarList :rows="mixRows" :colors="CHANNEL_COLORS" :series-labels="CHANNEL_LABELS" :format="formatPercent" />
            </ChartCard>

            <ChartCard
              title="尺寸分布"
              subtitle="外套、短踢、帽踢等有尺寸的商品，各尺寸的件數占比"
              :legend="CHANNELS"
              :table="channelSizeTable"
              :empty="!stand.sizes.length"
            >
              <ColumnChart
                :labels="stand.sizes.map((row) => row.label)"
                :series="channelSizeSeries"
                label="線上與現場各尺寸件數占比長條圖"
                :format="formatPercent"
                :axis-format="formatPercentTick"
                :tooltip-title="(i) => `尺寸 ${stand.sizes[i].label}`"
              />
            </ChartCard>
          </div>
        </div>
      </section>

      <p class="page-footnote">
        日期與時段以台灣時間計算。「同期」只比較往年開賣後同一天、同一時刻為止的資料；「全期」比較往年整段銷售期間。
        開賣前成立的訂單算在第 1 天，往年結束日之後的訂單算在最後一天。平均客單價不含 NT$0 的訂單（例如公關品）。
        下單熱力圖、促銷成效、客群商品偏好與購物籃分析不含公關品訂單。往年匯入的資料沒有記錄滿額贈品，顯示為「—」。
        客群商品偏好與購物籃分析依商品類別計算，往年的商品依名稱歸入今年的類別（例如黑色短踢算短踢、各款鑰匙圈合併）。
        交叉購買的「倍」是提升度：買了左側類別的訂單也買上方類別的比例，除以全部訂單買上方類別的比例；大於 1 倍代表兩者常一起買，適合做成組合或加購。
        校慶現場銷售來自「校慶銷售登記」，以原價計算、沒有優惠；往年沒有現場銷售資料，所以總營收與現場銷售不和往年比較。
        除了總營收與總售出件數，現場銷售之前的圖表都只含線上訂單。線上與現場比較的商品組合與尺寸分布不含公關品訂單。
      </p>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, provide, ref } from 'vue'
import { taiwanDate } from 'shared/format'
import BarList from 'src/components/analytics/BarList.vue'
import ChartCard from 'src/components/analytics/ChartCard.vue'
import ColumnChart from 'src/components/analytics/ColumnChart.vue'
import HeatGrid from 'src/components/analytics/HeatGrid.vue'
import LineChart from 'src/components/analytics/LineChart.vue'
import StackedBars from 'src/components/analytics/StackedBars.vue'
import { INK, RAMPS, rampColor } from 'src/components/analytics/chart'
import { useSalesAnalytics } from 'src/composables/useSalesAnalytics'
import { useToastStore } from 'src/stores/toast'
import { downloadElementAsPdf } from 'src/utils/pdf'
import {
  formatCompact,
  formatCount,
  formatCurrency,
  formatDay,
  formatDecimal,
  formatPercent,
  OTHER_CATEGORY,
  WEEKDAY_LABELS
} from 'src/utils/salesAnalytics'

// This year is the accent; the year it's compared with is gray context.
const CURRENT_COLOR = '#06c'
const PREVIOUS_COLOR = '#86868b'
const TOP_PRODUCTS = 8
// Product categories in the mix chart, in catalog order. Neighbours in this
// order stay apart for color-blind readers (checked with the dataviz palette
// validator); 其他 is gray.
const CATEGORY_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6']
const OTHER_COLOR = '#aeaeb2'
// Online orders and stand sales, compared within this year: online keeps this
// year's blue, the stand takes the orange of the category palette (the pair
// was checked with the dataviz palette validator).
const STAND_COLOR = '#eb6834'
const CHANNELS = [
  { key: 'online', label: '線上', color: CURRENT_COLOR },
  { key: 'stand', label: '現場', color: STAND_COLOR }
]
const CHANNEL_COLORS = CHANNELS.map((channel) => channel.color)
const CHANNEL_LABELS = CHANNELS.map((channel) => channel.label)
const CHANNEL_COLOR_OF = Object.fromEntries(CHANNELS.map((channel) => [channel.label, channel.color]))

// 全期: the compared year's whole sale. 同期: only up to the same day and time
// of its sale as now.
const BASIS_OPTIONS = [
  { value: 'full', label: '全期' },
  { value: 'same', label: '同期' }
]

// Totals (additive) grow through the sale; averages and rates don't. Once
// the stand has sales, the totals it also has are named as online only.
const KPI_META = {
  revenue: { label: '營收', onlineLabel: '線上營收', format: formatCurrency, additive: true },
  orders: { label: '訂單數', format: formatCount, additive: true },
  aov: { label: '平均客單價', format: formatCurrency, note: '不含 NT$0 訂單' },
  units: { label: '售出件數', onlineLabel: '線上售出件數', format: formatCount, additive: true },
  unitsPerOrder: { label: '平均每單件數', format: formatDecimal },
  comboRate: { label: '組合優惠使用率', format: formatPercent }
}

const METRICS = [
  { key: 'revenue', label: '營收', format: formatCurrency, axis: formatCompact },
  { key: 'orders', label: '訂單數', format: formatCount, axis: formatCount },
  { key: 'aov', label: '平均客單價', format: formatCurrency, axis: formatCompact }
]

const PROMOTION_METRICS = [
  { key: 'aov', label: '平均客單價', format: formatCurrency },
  { key: 'unitsPerOrder', label: '平均每單件數', format: formatDecimal }
]

const PAIR_METRICS = [
  {
    key: 'share',
    label: '同時購買率',
    subtitle: '買了左側類別的訂單中，也買了上方類別的比例',
    cell: (value) => `${Math.round(value * 100)}%`
  },
  {
    key: 'lift',
    label: '提升度',
    subtitle: '同時購買率是上方類別整體購買率的幾倍：藍色高於 1 倍，常一起買；紅色低於 1 倍，很少一起買',
    cell: (value) => value.toFixed(1)
  }
]

const MIX_DIMENSIONS = [
  { key: 'identities', label: '身分', subtitle: '各身分' },
  { key: 'grades', label: '建中年級', subtitle: '建國中學各年級' }
]

// Online and stand added up (the top tiles) and side by side (通路占比).
const CHANNEL_METRICS = [
  { key: 'revenue', label: '營收', total: '總營收', format: formatCurrency },
  { key: 'units', label: '售出件數', total: '總售出件數', format: formatUnits },
  { key: 'orders', label: '筆數', format: (value) => `${formatCount(value)} 筆` }
]

const ARROWS = { up: '▲', down: '▼', flat: '－' }
const CHANGE_WORDS = { up: '成長', down: '減少', flat: '' }
const HOUR_LABELS = Array.from({ length: 24 }, (_, hour) => String(hour))

const {
  loading,
  liveError,
  updatedAt,
  basis,
  archives,
  compareYear,
  archiveLoading,
  current,
  previous,
  report,
  standLoading,
  standError,
  stand,
  importDraft,
  importSummary,
  importing,
  readImportFile,
  cancelImport,
  confirmImport
} = useSalesAnalytics()

// The variant each card with buttons shows. The PDF shows them all (see shown()).
const slotMetricKey = ref('revenue')
const groupMetricKey = ref('revenue')
const promotionMetricKey = ref('aov')
const mixDimensionKey = ref('identities')
const pairMetricKey = ref('share')
// The year each heatmap shows; they show one at a time.
const rhythmYear = ref('current')
const basketYear = ref('current')

const hasPrevious = computed(() => report.value.hasPrevious)
const timeline = computed(() => report.value.timeline)
const seriesLabels = computed(() =>
  hasPrevious.value ? [`${current.value.year} 年`, `${previous.value.year} 年`] : [`${current.value.year} 年`]
)
const colors = computed(() => (hasPrevious.value ? [CURRENT_COLOR, PREVIOUS_COLOR] : [CURRENT_COLOR]))
const legend = computed(() => seriesLabels.value.map((label, i) => ({ label, color: colors.value[i] })))

function formatClock(date, short = false) {
  if (!date) return ''
  return date.toLocaleTimeString('zh-TW', {
    hour12: false,
    timeZone: 'Asia/Taipei',
    hour: '2-digit',
    minute: '2-digit',
    second: short ? undefined : '2-digit'
  })
}

function formatUnits(value) {
  return `${formatCount(value)} 件`
}

function formatPercentTick(value) {
  return `${Math.round(value * 100)}%`
}

function shortDate(isoDate) {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

const periodNote = computed(() => {
  const cur = current.value
  const parts = [
    cur.elapsed < 0
      ? `今年 ${shortDate(cur.openDate)} 開賣，尚未開始`
      : `今年 ${shortDate(cur.openDate)} 開賣，今天是第 ${cur.days} 天`
  ]
  const prev = previous.value
  if (prev) {
    parts.push(`比較 ${prev.year} 年（${shortDate(prev.openDate)}–${shortDate(prev.closeDate)}，共 ${prev.days} 天）`)
    if (report.value.sameTime) parts.push(`同期：${prev.year} 年只算到開賣第 ${cur.days} 天 ${formatClock(new Date(), true)}`)
  }
  return parts.join('　·　')
})

// ---- KPI tiles ----

// What the compared year's numbers cover.
const compareLabel = computed(() => `${previous.value?.year} 年${report.value.sameTime ? '同期' : '全期'}`)

// Change against the compared year; none when it had nothing to compare with.
function change(value, previousValue) {
  if (value == null || !previousValue) return null
  const ratio = (value - previousValue) / previousValue
  if (Math.abs(ratio) < 0.0005) return { direction: 'flat', text: '持平' }
  return { direction: ratio > 0 ? 'up' : 'down', text: formatPercent(Math.abs(ratio)) }
}

const kpis = computed(() =>
  report.value.kpis.map((kpi) => {
    const meta = KPI_META[kpi.key]
    // A running total against a finished year's total is progress, not a drop.
    const progress = meta.additive && report.value.ongoing && !report.value.sameTime && kpi.previous > 0
    return {
      key: kpi.key,
      label: (stand.value.count && meta.onlineLabel) || meta.label,
      note: meta.note,
      value: meta.format(kpi.value),
      previous: meta.format(kpi.previous),
      previousFull: kpi.previousFull == null ? '' : meta.format(kpi.previousFull),
      progress: progress ? `已達 ${formatPercent(kpi.value / kpi.previous)}` : '',
      change: progress ? null : change(kpi.value, kpi.previous)
    }
  })
)

// ---- Time ----

function dayTick(i) {
  return `第${i + 1}天`
}

function dayTitle(i) {
  return `開賣第 ${i + 1} 天`
}

function timeSeries(metric) {
  const series = [{
    key: 'current',
    label: seriesLabels.value[0],
    color: CURRENT_COLOR,
    values: timeline.value.current[metric],
    detail: (i) => formatDay(timeline.value.dayStart(current.value, i))
  }]
  if (timeline.value.previous) {
    series.push({
      key: 'previous',
      label: seriesLabels.value[1],
      color: PREVIOUS_COLOR,
      values: timeline.value.previous[metric],
      detail: (i) => formatDay(timeline.value.dayStart(previous.value, i))
    })
  }
  return series
}

const cumulativeSeries = computed(() => timeSeries('cumulative'))
// Per metric key, like the other charts with variants below.
const slotSeries = computed(() => Object.fromEntries(METRICS.map((metric) => [metric.key, timeSeries(metric.key)])))
const timelineEmpty = computed(() =>
  !cumulativeSeries.value.some((series) => series.values.some((value) => value > 0))
)

// ---- Shares (hours, order values, items per order, sizes) ----

const hourRows = computed(() =>
  report.value.hours.current.map((entry, hour) => ({
    label: `${hour}:00–${hour}:59`,
    current: entry,
    previous: report.value.hours.previous[hour]
  }))
)

function isEmptyShares(rows) {
  return !rows.some((row) => row.current.count || (hasPrevious.value && row.previous.count))
}

// Column series from rows of { current: { count, share }, previous: {...} }.
function shareColumns(rows, unit) {
  const series = [{
    key: 'current',
    label: seriesLabels.value[0],
    color: CURRENT_COLOR,
    values: rows.map((row) => row.current.share),
    detail: (i) => `${formatCount(rows[i].current.count)} ${unit}`
  }]
  if (hasPrevious.value) {
    series.push({
      key: 'previous',
      label: seriesLabels.value[1],
      color: PREVIOUS_COLOR,
      values: rows.map((row) => row.previous.share),
      detail: (i) => `${formatCount(rows[i].previous.count)} ${unit}`
    })
  }
  return series
}

const hourSeries = computed(() => shareColumns(hourRows.value, '筆'))
const sizeSeries = computed(() => shareColumns(report.value.sizes, '件'))

// Bar rows from rows of { label, current, previous }.
function barRows(rows, pick) {
  return rows.map((row) => ({
    label: row.label,
    values: hasPrevious.value ? [pick(row.current), pick(row.previous)] : [pick(row.current)]
  }))
}

// Bar rows for each of `metrics`, by key.
function metricRows(rows, metrics) {
  return Object.fromEntries(metrics.map((metric) => [metric.key, barRows(rows, (entry) => entry?.[metric.key] ?? null)]))
}

const identityRows = computed(() => metricRows(report.value.identities, METRICS))
const gradeRows = computed(() => metricRows(report.value.grades, METRICS))
const valueRows = computed(() => barRows(report.value.values, (entry) => entry.share))
const unitRows = computed(() => barRows(report.value.units, (entry) => entry.share))

// ---- Promotions ----

const promotionsEmpty = computed(() =>
  !report.value.promotions.some((row) => row.current?.orders || (hasPrevious.value && row.previous?.orders))
)
// The gift is missing (null) for imported years.
const promotionUsageRows = computed(() =>
  barRows(report.value.promotions.filter((row) => row.key !== 'none'), (entry) => entry?.share ?? null)
)
const promotionValueRows = computed(() =>
  metricRows(report.value.promotions.filter((row) => row.key !== 'gift'), PROMOTION_METRICS)
)

const discountStats = computed(() => {
  const { current: now, previous: past } = report.value.discounts
  return [
    { label: '折扣率', value: formatPercent(now.rate), previous: formatPercent(past.rate) },
    { label: '折抵金額', value: formatCurrency(now.discount), previous: formatCurrency(past.discount) }
  ]
})

// ---- Product mix by customer group ----

const mixColors = computed(() =>
  Object.fromEntries(report.value.mix.categories.map((category, i) => [
    category,
    category === OTHER_CATEGORY ? OTHER_COLOR : CATEGORY_COLORS[i]
  ]))
)
const mixLegend = computed(() => report.value.mix.categories.map((label) => ({ label, color: mixColors.value[label] })))

// Per grouping (身分, 建中年級): its bars, table, and whether it has any units.
const mixViews = computed(() =>
  Object.fromEntries(MIX_DIMENSIONS.map((dimension) => {
    const groups = report.value.mix[dimension.key]
    const years = (row) => [row.current, row.previous].slice(0, seriesLabels.value.length)
    return [dimension.key, {
      empty: !groups.some((row) => row.current.units || (hasPrevious.value && row.previous.units)),
      rows: groups.map((row) => ({
        label: row.label,
        bars: years(row).map((mix, i) => ({ label: seriesLabels.value[i], segments: mix.segments }))
      })),
      table: {
        columns: ['客群', ...report.value.mix.categories, '售出件數'],
        rows: groups.flatMap((row) =>
          years(row).map((mix, i) => [
            hasPrevious.value ? `${row.label}（${seriesLabels.value[i]}）` : row.label,
            ...mix.segments.map((segment) => `${formatPercent(segment.share)}（${formatCount(segment.count)}）`),
            formatCount(mix.units)
          ])
        )
      }
    }]
  }))
)

// ---- Heatmaps (one year at a time) ----

const shownSides = computed(() => (hasPrevious.value ? ['current', 'previous'] : ['current']))

function yearLabel(side) {
  return seriesLabels.value[side === 'current' ? 0 : 1]
}

// One per year shown: its blue ramp, or gray for the compared year.
const yearViews = computed(() =>
  shownSides.value.map((side) => ({
    key: side,
    side,
    label: yearLabel(side),
    ramp: side === 'current' ? RAMPS.blue : RAMPS.gray
  }))
)

// The picked year, or this year when there's nothing to compare with.
function pickedSide(choice) {
  return hasPrevious.value ? choice : 'current'
}

// Names the year shown, when there are two to pick from (the PDF has no buttons).
function yearPrefix(view) {
  return hasPrevious.value ? `${view.label}，` : ''
}

// The top of a heatmap's scale, over both years so they shade alike.
function matrixMax(matrices) {
  return Math.max(0, ...matrices.flatMap((matrix) => matrix.flatMap((row) => row.map((cell) => cell?.share || 0))))
}

// Light to dark up to `max`. Zero is the surface wash, so "none" differs from "a little".
function sequentialFill(ramp, max) {
  return (value) => (value > 0 && max > 0 ? rampColor(ramp, value / max) : INK.hover)
}

const weekHourMax = computed(() => matrixMax(shownSides.value.map((side) => report.value.weekHours[side])))

// Per year: the shares, shading, key, table, and whether it has any orders.
const weekHours = computed(() =>
  Object.fromEntries(yearViews.value.map((view) => {
    const matrix = report.value.weekHours[view.side]
    return [view.side, {
      values: matrix.map((row) => row.map((cell) => cell.share)),
      fill: sequentialFill(view.ramp, weekHourMax.value),
      scale: { start: formatPercent(0), end: formatPercent(weekHourMax.value), colors: view.ramp },
      empty: !matrix.some((row) => row.some((cell) => cell.count)),
      table: {
        columns: ['時段', ...WEEKDAY_LABELS],
        rows: HOUR_LABELS.map((hour, c) => [
          `${hour}:00–${hour}:59`,
          ...matrix.map((row) => `${formatPercent(row[c].share)}（${formatCount(row[c].count)}）`)
        ])
      }
    }]
  }))
)

function weekHourTooltip(side, r, c) {
  const line = (lineSide) => {
    const cell = report.value.weekHours[lineSide][r][c]
    return `${yearLabel(lineSide)} ${formatPercent(cell.share)}（${formatCount(cell.count)} 筆）`
  }
  return {
    title: `${WEEKDAY_LABELS[r]} ${c}:00–${c}:59`,
    // The shown year first.
    lines: (side === 'current' ? shownSides.value : ['previous', 'current']).map(line)
  }
}

const pairMax = computed(() => matrixMax(shownSides.value.map((side) => report.value.basket.pairs[side].cells)))

// Lift on a log scale around 1, out to the furthest cell (at least 2×, at
// most 4×, so one rare pair doesn't wash out the rest).
const liftSpan = computed(() => {
  const logs = shownSides.value.flatMap((side) =>
    report.value.basket.pairs[side].cells.flat().filter((cell) => cell?.lift > 0).map((cell) => Math.abs(Math.log2(cell.lift)))
  )
  return Math.min(Math.max(1, ...logs), 2)
})

function liftFill(lift) {
  // Never bought together (0) is the far red end.
  const t = Math.log2(lift) / liftSpan.value
  return t >= 0 ? rampColor(RAMPS.above, t) : rampColor(RAMPS.below, -t)
}

function pairScale(metric, view) {
  if (metric.key === 'lift') {
    const end = (power) => `${Number((2 ** power).toFixed(2))} 倍`
    return { start: end(-liftSpan.value), end: end(liftSpan.value), colors: [...RAMPS.below].reverse().concat(RAMPS.above.slice(1)) }
  }
  return { start: '0%', end: metric.cell(pairMax.value), colors: view.ramp }
}

function formatLift(lift) {
  return lift == null ? '—' : `${lift.toFixed(1)} 倍`
}

// One per metric and year, keyed like `share:current`.
const pairViews = computed(() =>
  PAIR_METRICS.flatMap((metric) => yearViews.value.map((view) => {
    const { labels, cells } = report.value.basket.pairs[view.side]
    return {
      key: `${metric.key}:${view.side}`,
      metric,
      view,
      labels,
      cells,
      values: cells.map((row) => row.map((cell) => cell?.[metric.key] ?? null)),
      fill: metric.key === 'lift' ? liftFill : sequentialFill(view.ramp, pairMax.value),
      scale: pairScale(metric, view),
      empty: !cells.some((row) => row.some(Boolean)),
      table: {
        columns: ['買了＼也買了', ...labels],
        rows: cells.map((row, r) => [
          labels[r],
          ...row.map((cell) => (cell ? `${formatPercent(cell.share)}（${formatLift(cell.lift)}）` : '—'))
        ])
      }
    }
  }))
)

function pairTooltip(pair, r, c) {
  const cell = pair.cells[r][c]
  const [bought, also] = [pair.labels[r], pair.labels[c]]
  return {
    title: `${yearPrefix(pair.view)}買了${bought}的 ${formatCount(cell.base)} 筆訂單`,
    lines: [
      `${formatPercent(cell.share)}（${formatCount(cell.count)} 筆）也買了${also}`,
      `提升度 ${formatLift(cell.lift)}`
    ]
  }
}

const penetrationRows = computed(() => barRows(report.value.basket.products, (entry) => entry.share))

const productLists = computed(() => {
  const list = (label, color, products) => ({
    label,
    color,
    rows: products.slice(0, TOP_PRODUCTS).map((product) => ({ label: product.label, values: [product.units] }))
  })
  const lists = [list(seriesLabels.value[0], CURRENT_COLOR, report.value.products.current)]
  if (hasPrevious.value) lists.push(list(seriesLabels.value[1], PREVIOUS_COLOR, report.value.products.previous))
  return lists
})

// ---- Stand sales, and online against the stand ----

// Each metric's online and stand figures, with their shares of the two added up.
function channelParts(metric) {
  const values = [stand.value.online[metric.key], stand.value.summary[metric.key]]
  const sum = values[0] + values[1]
  return CHANNELS.map((channel, i) => ({
    ...channel,
    count: values[i],
    share: sum ? values[i] / sum : 0,
    value: metric.format(values[i])
  }))
}

const totals = computed(() =>
  CHANNEL_METRICS.filter((metric) => metric.total).map((metric) => ({
    key: metric.key,
    label: metric.total,
    value: metric.format(stand.value.online[metric.key] + stand.value.summary[metric.key]),
    parts: channelParts(metric)
  }))
)

const standKpis = computed(() => {
  const { summary, online, payments } = stand.value
  const [cash, ...others] = payments
  const otherPaid = others.filter((method) => method.sales)
  return [
    { key: 'revenue', label: '現場營收', value: formatCurrency(summary.revenue) },
    { key: 'orders', label: '銷售筆數', value: formatCount(summary.orders) },
    { key: 'units', label: '售出件數', value: formatCount(summary.units) },
    {
      key: 'aov',
      label: '平均每筆金額',
      value: formatCurrency(summary.aov),
      note: `線上平均客單價 ${formatCurrency(online.aov)}`
    },
    {
      key: 'unitsPerOrder',
      label: '平均每筆件數',
      value: formatDecimal(summary.unitsPerOrder),
      note: `線上平均每單 ${formatDecimal(online.unitsPerOrder)} 件`
    },
    {
      key: 'cash',
      label: '現金收入',
      value: formatCurrency(cash.revenue),
      note: otherPaid.length
        ? otherPaid.map((method) => `${method.label} ${formatCurrency(method.revenue)}`).join('・')
        : '全部收現金'
    }
  ]
})

const standDayRows = computed(() => stand.value.days.map((day) => ({ label: day.label, values: [day.revenue] })))
const standProductRows = computed(() =>
  stand.value.products.map((product) => ({ label: product.label, values: [product.units] }))
)

const standHourSeries = computed(() => {
  const { hours } = stand.value
  return [{
    key: 'stand',
    label: '現場',
    color: STAND_COLOR,
    values: hours.map((row) => row.share),
    detail: (i) => `${formatCount(hours[i].count)} 筆・${formatCurrency(hours[i].revenue)}`
  }]
})

const channelRows = computed(() =>
  CHANNEL_METRICS.map((metric) => ({ label: metric.label, bars: [{ label: '', segments: channelParts(metric) }] }))
)

const mixRows = computed(() =>
  stand.value.mix.map((row) => ({ label: row.label, values: CHANNELS.map((channel) => row[channel.key].share) }))
)

// Column series from rows of { online: { count, share }, stand: {...} }.
const channelSizeSeries = computed(() =>
  CHANNELS.map((channel) => ({
    key: channel.key,
    label: channel.label,
    color: channel.color,
    values: stand.value.sizes.map((row) => row[channel.key].share),
    detail: (i) => formatUnits(stand.value.sizes[i][channel.key].count)
  }))
)

// ---- Table views ----

function seriesTable(series, format) {
  return {
    columns: ['天數', ...series.map((s) => s.label)],
    rows: Array.from({ length: timeline.value.days }, (_, i) => [
      dayTitle(i),
      ...series.map((s) => format(s.values[i] ?? null))
    ])
  }
}

function shareTable(header, rows, unit) {
  const cell = (entry) => `${formatPercent(entry.share)}（${formatCount(entry.count)} ${unit}）`
  return {
    columns: [header, ...seriesLabels.value],
    rows: rows.map((row) => [row.label, cell(row.current), ...(hasPrevious.value ? [cell(row.previous)] : [])])
  }
}

function groupTable(header, rows) {
  const columns = [header]
  seriesLabels.value.forEach((year) => columns.push(`${year}營收`, `${year}訂單`, `${year}客單價`))
  return {
    columns,
    rows: rows.map((row) => [
      row.label,
      ...[row.current, row.previous]
        .slice(0, seriesLabels.value.length)
        .flatMap((summary) => [formatCurrency(summary.revenue), formatCount(summary.orders), formatCurrency(summary.aov)])
    ])
  }
}

const cumulativeTable = computed(() => seriesTable(cumulativeSeries.value, formatCurrency))
const slotTables = computed(() =>
  Object.fromEntries(METRICS.map((metric) => [metric.key, seriesTable(slotSeries.value[metric.key], metric.format)]))
)
const hourTable = computed(() => shareTable('時段', hourRows.value, '筆'))
const identityTable = computed(() => groupTable('身分', report.value.identities))
const gradeTable = computed(() => groupTable('年級', report.value.grades))
const valueTable = computed(() => shareTable('訂單金額（NT$）', report.value.values, '筆'))
const unitTable = computed(() => shareTable('件數', report.value.units, '筆'))
const sizeTable = computed(() => shareTable('尺寸', report.value.sizes, '件'))

const penetrationTable = computed(() => shareTable('商品類別', report.value.basket.products, '筆'))

const standDayTable = computed(() => ({
  columns: ['日期', '營收', '筆數', '件數'],
  rows: stand.value.days.map((day) => [day.label, formatCurrency(day.revenue), formatCount(day.orders), formatCount(day.units)])
}))

const standProductTable = computed(() => ({
  columns: ['商品', '件數', '金額'],
  rows: stand.value.products.map((product) => [product.label, formatCount(product.units), formatCurrency(product.amount)])
}))

const standHourTable = computed(() => ({
  columns: ['時段', '筆數占比', '營收'],
  rows: stand.value.hours.map((row) => [
    `${row.hour}:00–${row.hour}:59`,
    `${formatPercent(row.share)}（${formatCount(row.count)} 筆）`,
    formatCurrency(row.revenue)
  ])
}))

const channelTable = computed(() => ({
  columns: ['項目', ...CHANNEL_LABELS, '合計'],
  rows: CHANNEL_METRICS.map((metric) => {
    const parts = channelParts(metric)
    return [
      metric.label,
      ...parts.map((part) => `${part.value}（${formatPercent(part.share)}）`),
      metric.format(parts[0].count + parts[1].count)
    ]
  })
}))

// Rows of { label, online: { count, share }, stand: {...} } by channel.
function channelShareTable(header, rows, unit) {
  const cell = (entry) => `${formatPercent(entry.share)}（${formatCount(entry.count)} ${unit}）`
  return {
    columns: [header, ...CHANNEL_LABELS],
    rows: rows.map((row) => [row.label, ...CHANNELS.map((channel) => cell(row[channel.key]))])
  }
}

const mixTable = computed(() => channelShareTable('商品', stand.value.mix, '件'))
const channelSizeTable = computed(() => channelShareTable('尺寸', stand.value.sizes, '件'))

const promotionUsageTable = computed(() => {
  const cell = (entry) => (entry ? `${formatPercent(entry.share)}（${formatCount(entry.orders)} 筆）` : '—')
  const years = (row) => [row.current, row.previous].slice(0, seriesLabels.value.length)
  const { current: now, previous: past } = report.value.discounts
  const totals = (label, format, key) => [label, ...[now, past].slice(0, seriesLabels.value.length).map((d) => format(d[key]))]
  return {
    columns: ['優惠', ...seriesLabels.value],
    rows: [
      ...report.value.promotions.filter((row) => row.key !== 'none').map((row) => [row.label, ...years(row).map(cell)]),
      totals('折扣率', formatPercent, 'rate'),
      totals('折抵金額', formatCurrency, 'discount')
    ]
  }
})

const promotionValueTable = computed(() => {
  const columns = ['訂單類型']
  seriesLabels.value.forEach((year) => columns.push(`${year}訂單`, `${year}客單價`, `${year}每單件數`))
  return {
    columns,
    rows: report.value.promotions
      .filter((row) => row.key !== 'gift')
      .map((row) => [
        row.label,
        ...[row.current, row.previous]
          .slice(0, seriesLabels.value.length)
          .flatMap((entry) => [formatCount(entry.orders), formatCurrency(entry.aov), formatDecimal(entry.unitsPerOrder)])
      ])
  }
})

const productTable = computed(() => {
  const now = new Map(report.value.products.current.map((product) => [product.label, product]))
  const past = new Map(hasPrevious.value ? report.value.products.previous.map((product) => [product.label, product]) : [])
  const columns = ['商品']
  seriesLabels.value.forEach((year) => columns.push(`${year}件數`, `${year}金額（折扣前）`))
  return {
    columns,
    rows: [...new Set([...now.keys(), ...past.keys()])].map((label) => [
      label,
      ...[now, past]
        .slice(0, seriesLabels.value.length)
        .flatMap((products) => [formatCount(products.get(label)?.units || 0), formatCurrency(products.get(label)?.amount || 0)])
    ])
  }
})

// ---- PDF export ----

const toast = useToastStore()
const pageRoot = ref(null)
const exporting = ref(false)
const exportStamp = ref('')
// Chart cards hide their buttons too, and show their chart even when the table is open.
provide('exportingPdf', exporting)

// The variants a card with buttons shows: the picked one on screen; in the
// PDF, which has no buttons, every one (each its own card).
function shown(variants, key) {
  if (exporting.value) return variants
  return [variants.find((variant) => variant.key === key) || variants[0]]
}

// A card's title, naming its variant in the PDF.
function variantTitle(title, ...names) {
  return exporting.value ? [title, ...names.filter(Boolean)].join('・') : title
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve))
}

// The report with every chart variant, without the controls. html2pdf lays
// its copy out at the PDF's printable width, so the page is narrowed to that
// width first (.exporting) and the charts get a few frames to draw at it.
async function exportPdf() {
  if (exporting.value) return
  toast.show('正在產生 PDF…')
  exportStamp.value = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false })
  exporting.value = true
  try {
    await nextTick()
    for (let i = 0; i < 3; i++) await nextFrame()
    await downloadElementAsPdf(pageRoot.value, `財務報表_${taiwanDate()}.pdf`)
  } catch (error) {
    console.error('PDF export failed:', error)
    toast.show('PDF 匯出失敗，請再試一次')
  } finally {
    exporting.value = false
  }
}

// ---- Import ----

const importOpen = ref(false)

function onImportFile(event) {
  const [file] = event.target.files
  // Lets the same file be picked again after a cancel.
  event.target.value = ''
  if (file) readImportFile(file)
}

async function saveImport() {
  if (await confirmImport()) importOpen.value = false
}

function closeImport() {
  cancelImport()
  importOpen.value = false
}
</script>

<style scoped>
@import 'src/css/salesanalyticspage.scss';
</style>
