Project: TokenBro

The current project is a solana TWAP trading bot which when run enables a web ui using which users can log in using their phantom wallet and subscribe to the services of the bot. When the user subscription is validated from db and deemed active, user's token balances are fetched from user's phantom wallet, user can either choose an of the existing tokens in his wallet or use a custom token link to get new token. user can then define buy/sell the total allocated amount, daily allocation and the spread for the trades. Under advanced tab there are few more parameters user can define like the time duration and the intervals, if nothing is defined then the bot defaults to its inbuilt values. Now when the the user executes an order and hits execute order, the relavent tokens are deposited into the trading wallet and respective data is stored in db. and in the bots tab, user can then choose to start/pause or reset(refund and delete) the bots, this bots are seperate processes and multiple of them can run simultaneously. The trades are properly executed and managed in db showing progress and status of bar which updates when ever trades executed.

Current issues observed:

1. deposits are done right, the transaction signed by user and sent to trade wallet, but when I hit start button it updates to running but trade execution doesnt start and logs arent reflected at all.
2. I think there is a mismatch of where the logic is defined and the data store and update. 

suggestions:

Add detailed logging on all points right from start to trade execution including logging requests, responses, db update rows everything, log everything.

Try to resolve the TWAP execution issue.
