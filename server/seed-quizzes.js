// Starting trials, built from the Guild's own lessons. 8 trials x 25 XP = 200 XP.
// Format: [question, [options], index of correct option, explanation]
const trial = (title, subtitle, questions) => ({
  title,
  subtitle,
  xp: 25,
  questions: questions.map(([q, options, answer, why]) => ({ q, options, answer, why })),
});

export const SEED_QUIZZES = [
  trial("The Initiate's Oath", "Golden Rules & Discipline", [
    ["What is the first Golden Rule?", ["Size up fast", "Study before you trade", "Follow social media", "Trade every candle"], 1, "Preparation removes uncertainty, and with it, fear."],
    ["Before you enter a trade you must know your:", ["Favorite ticker", "Exit", "Neighbor's position", "Lucky number"], 1, "Stop, target and invalidation level come first."],
    ["How many contracts does a new Guild member start with?", ["As many as possible", "10", "1", "100"], 2, "Scale only after consistency."],
    ["You just took a loss. What do you do with your size?", ["Double it", "Do not size up", "Triple it to win it back", "Go all in"], 1, "Sizing up after a loss is revenge trading."],
    ["Who is your commander?", ["Your gut", "A chat room", "The news ticker", "The trend"], 3, "Follow the trend; do not fight it."],
  ]),
  trial("Trial of the Candle", "Candlestick Reading", [
    ["A small body near the top with a long lower wick is a:", ["Shooting star", "Hammer", "Marubozu", "Engulfing"], 1, "Sellers pushed down, buyers took it back."],
    ["A shooting star matters most:", ["At resistance after a strong run up", "In the middle of nowhere", "At support after a fall", "Only premarket"], 0, "It shows buyers exhausting at the top."],
    ["A doji signals:", ["Full conviction", "A guaranteed reversal", "Indecision", "Low risk"], 2, "The next candle is the answer."],
    ["A full body with almost no wicks is a:", ["Doji", "Hammer", "Marubozu", "Morning star"], 2, "One side dominated from open to close."],
    ["In a bullish engulfing:", ["Two dojis appear", "A large green candle engulfs a prior red body", "A red candle engulfs a green one", "Price never trades"], 1, "Buyers overpower sellers."],
  ]),
  trial("The Stonewall Trial", "Support, Resistance & Even Numbers", [
    ["Support is best described as:", ["The floor where buyers step in", "The ceiling where sellers step in", "A moving average only", "The opening price"], 0, "Selling pressure exhausts and buyers appear."],
    ["Price breaks resistance, then retests it from above and holds. This is:", ["A failed breakout", "Resistance flipping to support", "A doji", "A gap fill"], 1, "The old ceiling becomes the new floor."],
    ["Price wicks above resistance but keeps closing below it. That means:", ["Breakout confirmed", "Support is gone", "Sellers are still defending the level", "Volume no longer matters"], 2, "A level is not broken until price closes beyond it."],
    ["Why do even numbers like $50 matter?", ["Exchanges stop trading there", "They are guaranteed reversals", "Options expire there", "Orders and stops cluster there"], 3, "They are psychological levels the whole market watches."],
    ["A support or resistance level is really a:", ["Perfect line", "Zone", "Promise", "Single tick"], 1, "Price reacts to zones, not perfect lines."],
  ]),
  trial("The Watcher's Left Eye", "Look Left & Timeframes", [
    ["\"Look left\" means:", ["Watch a second monitor", "Buy puts", "Check how price reacted at this level before", "Read the news first"], 2, "Past reactions reveal real levels."],
    ["When timeframes disagree, which level carries more weight?", ["1 minute", "Higher timeframe", "Whichever you like", "Neither ever"], 1, "Higher timeframes override lower ones."],
    ["A 1-minute level is:", ["The strongest there is", "Weak alone, better when it aligns with 5m or 15m", "Useless to scalpers", "The same as a weekly level"], 1, "Never trust it on its own."],
    ["Which chart does the Guild use to confirm a 5m entry?", ["1 second", "Yearly", "None", "15 minute"], 3, "15m confirms 5m entries."],
    ["Which chart helps set the direction of the day?", ["1 hour", "1 minute", "5 second", "Monthly only"], 0, "1h structure shows the swing."],
  ]),
  trial("Rivers of the Trend", "Moving Averages", [
    ["Which average reacts fastest to price?", ["50 SMA", "20 EMA", "200 SMA", "They are identical"], 1, "The 20 EMA follows short-term momentum."],
    ["Price above the 200 SMA is generally:", ["Bearish", "Bullish", "Meaningless", "Halted"], 1, "The 200 SMA defines the long-term regime."],
    ["A Golden Cross is when:", ["A longer average crosses above a shorter one", "Price touches gold", "A shorter average crosses above a longer one", "Volume doubles"], 2, "It is a bullish trend signal, best confirmed with volume."],
    ["Moving averages work best in:", ["Trending markets", "Choppy sideways markets", "Closed markets", "Only penny stocks"], 0, "Chop produces false signals."],
    ["In an uptrend, pullbacks to the 20 EMA often act as:", ["A sell-everything signal", "A market halt", "Earnings", "Dynamic support"], 3, "Price often rides and bounces from it."],
  ]),
  trial("The Oath Against Guessing", "Planning & Confirmation", [
    ["A real plan answers:", ["Only how much you will make", "What, where and why you are entering", "Who else is in it", "Nothing until after"], 1, "If you cannot explain it, you do not take it."],
    ["Price is in the middle of nowhere, between levels. You:", ["Enter anyway", "Double your size", "Wait", "Flip a coin"], 2, "Let price come to your level."],
    ["Confirmation can be:", ["A candle close, retest, volume or completed pattern", "A feeling", "A social media post", "Boredom"], 0, "Let the market prove your idea first."],
    ["You discover a big move on social media. You are probably:", ["Early", "Late", "Guaranteed to profit", "Risk free"], 1, "Chasing is emotion, not logic."],
    ["Defined risk means:", ["You cannot lose", "You never use a stop", "You risk the whole account", "You know your maximum loss before entering"], 3, "One trade must never destroy your account."],
  ]),
  trial("The Contract Forge", "Options Basics", [
    ["A call generally benefits when the stock:", ["Goes down", "Goes up", "Never moves", "Is halted"], 1, "Calls are bullish exposure."],
    ["A put generally benefits when the stock:", ["Goes up", "Pays a dividend", "Goes down", "Splits"], 2, "Puts are bearish exposure."],
    ["The strike is:", ["The price level written into the contract", "Your profit", "The broker's fee", "The day's volume"], 0, "It is the contract's price level."],
    ["Theta describes:", ["Number of shares", "Time decay", "Trading volume", "Dividend yield"], 1, "Contracts lose time value as expiration nears."],
    ["A standard US equity option contract usually covers how many shares?", ["1", "10", "100", "1,000"], 2, "A $1.00 premium therefore costs about $100."],
  ]),
  trial("Laws of the Arena", "Accounts & Risk", [
    ["US stock trades typically settle in:", ["T+10", "T+1", "Instantly, always", "One month"], 1, "One business day after the trade."],
    ["Buying with unsettled cash and selling before that cash settles can cause a:", ["Good faith violation", "Golden cross", "Dividend", "Stock split"], 0, "Repeated violations restrict a cash account."],
    ["What happened to FINRA's $25,000 Pattern Day Trader minimum in 2026?", ["It was raised to $50,000", "Nothing changed", "It is being replaced by intraday margin rules", "It now applies to cash accounts"], 2, "Effective June 4, 2026, with brokers allowed to phase in until October 20, 2027. Ask your broker."],
    ["Margin:", ["Only amplifies gains", "Removes risk", "Is free money", "Amplifies both gains and losses"], 3, "It is borrowed buying power."],
    ["A good Guild member only trades with money that:", ["They can afford to lose", "Is meant for rent", "Is borrowed from friends", "Is needed tomorrow"], 0, "Survival comes first."],
  ]),
];
