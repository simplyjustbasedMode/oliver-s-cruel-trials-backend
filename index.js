const httpService = require("http")
const socketService = require("socket.io")
// const GetDate = new Date()
const pt = process.env.PORT || 3000;

// Debug Consts.
const isTesting = false

// Setup
const serverLink = httpService.createServer(
    function(req, res) {
        let hasWritten = false

        if (req.url == "/") {
            res.write("Die.")
            res.end()

            hasWritten = true
        }
    }
)
// http://127.0.0.1:5500

serverLink.listen(pt)

// socket estup
const io = socketService(serverLink, {cors:{
    origin: ["http://127.0.0.1:5500", "https://simplyjustbasedmode.github.io"],
    methods: ["GET", "POST"]
}})

// Variable City
let Rooms = {}
let socketToRoom = {}
let RoomToSocketId = {}

// Function City

// "Borrowed" Functipons
function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    // Generate a random index from 0 to i
    const j = Math.floor(Math.random() * (i + 1));
    
    // Swap elements array[i] and array[j]
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

const getLevenshteinDistance = (str1, str2) => {
  const track = Array(str2.length + 1).fill(null).map(() => Array(str1.length + 1).fill(null));
  
  for (let i = 0; i <= str1.length; i += 1) track[0][i] = i;
  for (let j = 0; j <= str2.length; j += 1) track[j][0] = j;
  
  for (let j = 1; j <= str2.length; j += 1) {
    for (let i = 1; i <= str1.length; i += 1) {
      const indicator = str1[i - 1] === str2[j - 1] ? 0 : 1;
      track[j][i] = Math.min(
        track[j][i - 1] + 1, // deletion
        track[j - 1][i] + 1, // insertion
        track[j - 1][i - 1] + indicator // substitution
      );
    }
  }
  return track[str2.length][str1.length];
}


let randomVar = 0
function joinEvent(clientData, clientSocket) {
    randomVar++

    if (socketToRoom[clientSocket.id]) {
        return
    }

    let Rc = clientData.roomCode

    // console.log(clientData)

    if (!Object.hasOwn(Rooms, Rc)) {
        io.to(clientSocket.id).emit('roomjoin_Event', {ConnectionToRoomInvalid:true})
    } else {
        for (const otherPlayerid of RoomToSocketId[Rc]) {
            let otherUser = Rooms[Rc]["players"][otherPlayerid]["Username"]

            if (otherUser == clientData.user) {
                clientData.user = "Overlaping User #" + randomVar
            }
        }

        for (const otherPlayerid of RoomToSocketId[Rc]) {

            io.to(otherPlayerid).emit('player_Event', 
                {Username:clientData.user, UserImage:clientData.image, UserColor:"white", hasJoined: true, isHost:false, isReady: false, chosenSongData: {}}
            )

            io.to(otherPlayerid).emit("serverMessage", {Message:clientData.user + " joined the room", color:"green"})
        }

        socketToRoom[clientSocket.id] = Rc
        RoomToSocketId[Rc].push(clientSocket.id)
        Rooms[Rc].players[clientSocket.id] = {Username:clientData.user, UserImage:clientData.image, UserColor:"white", hasJoined: true, isHost:false, isReady: false, chosenSongData: {}}
        io.to(clientSocket.id).emit('roomjoin_Event', {ConnectionToRoomValid:true, Room:Rooms[Rc]})
    }
}

function createEvent(clientData, clientSocket) {
    if (socketToRoom[clientSocket.id]) {
        return
    }

    const randomRoomNumber = String(Math.floor((1 + Math.random()) * 100000))

    const newRoomData = {
        roomCode: randomRoomNumber,
        host: clientData.user,
        hasStarted: false,
        atleastOneSubmitted: false,

        players: {
        [clientSocket.id]: {
                Username: clientData.user,
                UserImage: clientData.image,
                UserColor: "white",
                hasJoined: true,
                isHost: true,
                hasLeft: false,
                isReady: false,
                chosenSongData: {}
            }
        },

        gameStatus:{
            // Player: {SongObj:Obj, GameRoundPoints:Number, HasCorrectlyGuessed:bool}
        },

        // Held numbers for manipulation purposes
        hn1:0, // Players Loaded into song guessing
        hn2:0, // Players that have loaded the song
        hn3:-1,
        hn4:0,

        playerOrder: [],
        currentTimeout: null,

        theme: "None",
        themeimage: ""
    }

    Rooms[randomRoomNumber] = newRoomData
    socketToRoom[clientSocket.id] = randomRoomNumber
    RoomToSocketId[randomRoomNumber] = [clientSocket.id]

    io.to(clientSocket.id).emit('roomjoin_Event', {ConnectionToRoomValid:true, Room:newRoomData})
    io.to(clientSocket.id).emit("serverMessage", {Message:`Room Created! Code is: ${randomRoomNumber}`, color:"yellow"})
    console.log(Rooms, socketToRoom, RoomToSocketId)
}

function sendChatFinishedPeople(clientData, clientSocket, roomCode) {
    for (const otherPlayerid of RoomToSocketId[roomCode]) {
        // io.to(otherPlayerid).emit("serverMessage", {Message:Rooms[roomCode].players[clientSocket.id].Username + " has correctly guessed the song", color:"greenyellow"})
        if (Rooms[roomCode].gameStatus[otherPlayerid].HasCorrectlyGuessed) {
            io.to(otherPlayerid).emit('chat_Event', {Username:[Rooms[roomCode].players[clientSocket.id].Username], Text:clientData.text, color:"greenyellow"})
        }
    }
}

function chatEvent(clientData, clientSocket) {
    if (!socketToRoom[clientSocket.id]) {
        return
    }
    const roomCode = socketToRoom[clientSocket.id]

    if (Rooms[roomCode].hasStarted) {
        if (Rooms[roomCode].hn3 != -1) {
            const rm = Rooms[roomCode]
            const CurPS = rm.gameStatus[rm.playerOrder[rm.hn3]].SongObj

            const SAdist = getLevenshteinDistance(
                clientData.text.replace(/[^a-zA-Z0-9]/g, '').toLowerCase(), 
                CurPS.songAuthor.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
            )

            if ((SAdist <= 0) && (!Rooms[roomCode].gameStatus[clientSocket.id].HasCorrectlyGuessedArtist) && (Rooms[roomCode].guessVille)) {
                if (Rooms[roomCode].players[clientSocket.id].isHost) {
                    io.to(clientSocket.id).emit("serverMessage", {Message:`Do you wish to die?`, color:"red"})
                    return
                }

                Rooms[roomCode].aG = true
                Rooms[roomCode].gameStatus[clientSocket.id].HasCorrectlyGuessedArtist = true
                Rooms[roomCode].gameStatus[clientSocket.id].GameRoundPoints += 100
                Rooms[roomCode].gameStatus[clientSocket.id].AdditivePoints += 100

                for (const otherPlayerid of RoomToSocketId[roomCode]) {
                    io.to(otherPlayerid).emit("serverMessage", {Message:Rooms[roomCode].players[clientSocket.id].Username + " has correctly guessed the artist", color:"aqua"})
                }

                return
            }
        }

        if (Rooms[roomCode].gameStatus[clientSocket.id].HasCorrectlyGuessed) {
            // io.to(clientSocket.id).emit("serverMessage", {Message:`You may chat again once the next round starts`, color:"red"})
            sendChatFinishedPeople(clientData, clientSocket, roomCode)
            return
        }

        if ((Rooms[roomCode].hn3 != -1)) {
            const rm = Rooms[roomCode]
            const CurPS = rm.gameStatus[rm.playerOrder[rm.hn3]].SongObj
            
            const STdist = getLevenshteinDistance(
                clientData.text.replace(/[^a-zA-Z0-9]/g, '').toLowerCase(), 
                CurPS.songTitle.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
            )

            if ((STdist <= 0) && (!Rooms[roomCode].gameStatus[clientSocket.id].HasCorrectlyGuessed) && (Rooms[roomCode].guessVille)) {
                if (Rooms[roomCode].players[clientSocket.id].isHost) {
                    io.to(clientSocket.id).emit("serverMessage", {Message:`Do you wish to die?`, color:"red"})
                    return
                }

                Rooms[roomCode].gameStatus[clientSocket.id].HasCorrectlyGuessed = true
                
                let pointAmount = Math.round(300 * (30000 - (new Date().getTime() - Rooms[roomCode].currentRoundStartTime))/30000)
                pointAmount = Math.max(pointAmount, 0)

                Rooms[roomCode].sG = true 
                Rooms[roomCode].gameStatus[clientSocket.id].GameRoundPoints += pointAmount
                Rooms[roomCode].gameStatus[clientSocket.id].AdditivePoints += pointAmount


                for (const otherPlayerid of RoomToSocketId[roomCode]) {
                    io.to(otherPlayerid).emit("serverMessage", {Message:Rooms[roomCode].players[clientSocket.id].Username + " has correctly guessed the song", color:"greenyellow"})
                }

                return
            } else if ((STdist <= 1) && (!Rooms[roomCode].gameStatus[clientSocket.id].HasCorrectlyGuessed)) {
                io.to(clientSocket.id).emit("serverMessage", {Message:"You are close!", color:"white"})
                return
            }
        }

        if ((Rooms[roomCode].hn3 != -1)) {
            if (clientData.text.toLowerCase() == "!skip") {
                
                if (!(Rooms[roomCode].players[clientSocket.id].isHost)) { return }
                if (!Rooms[roomCode].currentTimeout) { return }
                if ((new Date().getTime() - Rooms[roomCode].currentRoundStartTime) >= 25000) {
                    io.to(clientSocket.id).emit("serverMessage", {Message:`Unable to skip at this moment`, color:"red"})
                    return
                }

                // clearTimeout(Rooms[roomCode].currentTimeout)
                Rooms[roomCode].Skip = true

                return 
            }
        }
    } 

    for (const playersocketid of RoomToSocketId[roomCode]) {
        io.to(playersocketid).emit('chat_Event', {Username:[Rooms[roomCode].players[clientSocket.id].Username], Text:clientData.text})
    }
}

function fixClientData(clientData) {
    // console.log("A", clientData, clientData.user.length, (!(clientData.user)))
    if ((!clientData.user) || (clientData.user.length < 1)) {
        clientData.user = "Oliver's Follower"
    }

    if ((!clientData.image) || (clientData.image.length < 10)) {
        clientData.image = "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQcgeQGGkD9IYW3T47yZHLlmqdWYkI3zVmM5JkEGZ6xOA&s=10"
    }

    return clientData
}

function leaveEvent(clientData, clientSocket) {
    if (!socketToRoom[clientSocket.id]) {
        return
    }

    let Rc = socketToRoom[clientSocket.id]
    delete socketToRoom[clientSocket.id]

    let user = Rooms[Rc].players[clientSocket.id].Username
    delete Rooms[Rc].players[clientSocket.id]

    let socketIndex = RoomToSocketId[Rc].indexOf(clientSocket.id)
    if (socketIndex > -1) {
        RoomToSocketId[Rc].splice(socketIndex, 1)
    }

    let itr = 0
    for (const otherPlayerid of RoomToSocketId[Rc]) {
        itr++

        io.to(otherPlayerid).emit('player_Event', 
            {Username:user, UserImage:"", UserColor:"white", hasLeft: true}
        )

        io.to(otherPlayerid).emit("serverMessage", {
            Message:user + " has left the room", color:"red"
        })
    }

    if (itr <= 0) {
        delete Rooms[Rc]
        delete RoomToSocketId[Rc]
    }

    // try {
    io.to(clientSocket.id).emit("ILeft", {})
    // } finally {

    // }
}

function themeChange(clientData, clientSocket) {
    // console.log('a')
    if (!socketToRoom[clientSocket.id]) {
        return
    }
    const roomCode = socketToRoom[clientSocket.id]

    if (!(Rooms[roomCode].host == Rooms[roomCode].players[clientSocket.id].Username)) {
        return
    }

    Rooms[roomCode].theme = clientData.newtheme

    for (const playersocketid of RoomToSocketId[roomCode]) {
        io.to(playersocketid).emit('themeChange', {theme:clientData.newtheme})
    }
}

function submitSong(clientData, clientSocket) {
    if (!socketToRoom[clientSocket.id]) {
        return
    }

    const roomCode = socketToRoom[clientSocket.id]
    let playerData = Rooms[roomCode].players[clientSocket.id]
    playerData.isReady = true

    if (clientData.songTitle.length <= 0) {
        clientData.songTitle = "|||LLL:::!!!JJJHHH"
    }

    if (clientData.songAuthor.length <= 0) {
        clientData.songAuthor = "|||LLL:::!!!JJJHHH"
    }

    playerData.chosenSongData = clientData
    Rooms[roomCode].atleastOneSubmitted = true

    for (const playersocketid of RoomToSocketId[roomCode]) {
        io.to(playersocketid).emit('player_Event', playerData)
    }
}

function startGame(clientData, clientSocket) {
    if (!socketToRoom[clientSocket.id]) {
        return
    }

    const roomCode = socketToRoom[clientSocket.id]
    // let playerData = Rooms[roomCode].players[clientSocket.id]

    if (!(Rooms[roomCode].host == Rooms[roomCode].players[clientSocket.id].Username)) {
        return
    }

    if (Rooms[roomCode].hasStarted) {
        return
    }

    if (!Rooms[roomCode].atleastOneSubmitted) {
        return
    }

    Rooms[roomCode].hasStarted = true

    // create GameStatus object
    let songOrder = []
    let maxPlayers = 0
    for (const playersocketid of RoomToSocketId[roomCode]) {
        let playerData = Rooms[roomCode].players[playersocketid]
        maxPlayers++
        Rooms[roomCode].gameStatus[playersocketid] = {
            GameRoundPoints: 0, HasCorrectlyGuessed:false, HasCorrectlyGuessedArtist:false, AdditivePoints: 0, User:playerData.Username,
        }

        if (Object.keys(playerData.chosenSongData).length > 0) {
            songOrder.push(playersocketid)
            Rooms[roomCode].gameStatus[playersocketid].SongObj = playerData.chosenSongData
        }
    } 

    Rooms[roomCode].playerOrder = shuffle(songOrder)
    let ShuffleOrder = Rooms[roomCode].playerOrder
    console.log(ShuffleOrder)

    // Check for if room has closed during the process (c1)
    if (!RoomToSocketId[roomCode]) {
        return
    }

    for (const playersocketid of RoomToSocketId[roomCode]) {
        io.to(playersocketid).emit('eventGameStarted')
    }

    // Constant check for if the room closes mid round to not error
    let checkRoomDestruction = function(selfInterval) {
        if (!RoomToSocketId[roomCode]) {
            if (selfInterval) {
                clearInterval(selfInterval)
            }

            return true
        }
    }

    // Function for the inital start; just makes sure everyone got the start event
    let playerReadyFunction = function(breakTimeCurrent, selfInterval, currentShuffleOrder) {
        console.log(maxPlayers, Rooms[roomCode].hn1)
        if ((breakTimeCurrent > 10000) || (Rooms[roomCode].hn1 == maxPlayers)) {
            clearInterval(selfInterval)

            for (const playersocketid of RoomToSocketId[roomCode]) {
                io.to(playersocketid).emit('loadSong', {
                    user:Rooms[roomCode].players[ShuffleOrder[currentShuffleOrder]].Username,
                    songData:Rooms[roomCode].gameStatus[ShuffleOrder[currentShuffleOrder]].SongObj,
                    maxObj:ShuffleOrder.length
                })
            }

            return true
        }

        return false
    }

    // Function for making sure everyone's loaded the song
    let songLoadedFunction = function(selfInterval, breakTimeCurrent, currentShuffleOrder) {
        if ((breakTimeCurrent > 10000) || (Rooms[roomCode].hn2 == maxPlayers)) {
            clearInterval(selfInterval)

            Rooms[roomCode].hn3 = currentShuffleOrder
            for (const playersocketid of RoomToSocketId[roomCode]) {
                io.to(playersocketid).emit('startGuess', {
                    user:Rooms[roomCode].players[ShuffleOrder[currentShuffleOrder]].Username,
                    songData:Rooms[roomCode].gameStatus[ShuffleOrder[currentShuffleOrder]].SongObj
                })
            }

            return true
        }
    }

    // Function for ending guesses
    let songGuessingEndedFunction = function(currentShuffleOrder) {
        for (const playersocketid of RoomToSocketId[roomCode]) {
            io.to(playersocketid).emit('stopGuess', {
                user:Rooms[roomCode].players[ShuffleOrder[currentShuffleOrder]].Username,
                RoomData:Rooms[roomCode].gameStatus
            })
        }
                                    
        // for (const playersocketid of RoomToSocketId[roomCode]) {
            // Rooms[roomCode].gameStatus[playersocketid].GameRoundPoints += Rooms[roomCode].gameStatus[playersocketid].AdditivePoints
            // Rooms[roomCode].gameStatus[playersocketid].AdditivePoints = 0
        // }
    }

    let gameFunction = function(shuffleInterval) {
        console.log("newGameCalled")
        let currentShuffleOrder = shuffleInterval

        let currentLoopStatus = 0
        let lastLoopStatus = -1

        let fCalled = [false, false, false, false]

        let mainInterval = setInterval(() => {

            // skip function
            if (!checkRoomDestruction()) {
                if (Rooms[roomCode].Skip) {
                    clearTimeout(Rooms[roomCode].currentTimeout)
                    Rooms[roomCode].Skip = false

                    Rooms[roomCode].guessVille = false
                    songGuessingEndedFunction(currentShuffleOrder)
                    currentLoopStatus = 3

                    for (const playersocketid of RoomToSocketId[roomCode]) {
                        io.to(playersocketid).emit('cleanUpForNewRound', {roundData:Rooms[roomCode].gameStatus})
                    }
                }
            }

            switch (currentLoopStatus) {
                // First initial load of starting game
                case 0:
                    if (fCalled[0]) { return } else { fCalled[0] = true }

                    let startGameInterval_Break = 0
                    let startGameInterval = setInterval(() => {
                        startGameInterval_Break += 10

                        if (!checkRoomDestruction(startGameInterval)) {
                            if (playerReadyFunction(startGameInterval_Break, startGameInterval, currentShuffleOrder)) {
                                currentLoopStatus = 1
                            }
                        }
                    }, 10)
                    break

                // Wait till all players have song loaded on client, then send event to start guessing
                case 1:
                    if (fCalled[1]) { return } else { fCalled[1] = true }

                    let loadSongInterval_Break = 0

                    Rooms[roomCode].currentRoundStartTime = new Date().getTime()
                    Rooms[roomCode].guessVille = true

                    let loadSongInterval = setInterval(() => {
                        loadSongInterval_Break += 10

                        if (!checkRoomDestruction(loadSongInterval)) {
                            if (songLoadedFunction(loadSongInterval, loadSongInterval_Break, currentShuffleOrder)) {
                                currentLoopStatus = 2
                            }
                        }
                    }, 10)
                    break

                // Set a 30s timeout (0.5s extra window) to stop the guessing
                case 2:
                    if (fCalled[2]) { return } else { fCalled[2] = true }


                    Rooms[roomCode].currentTimeout = setTimeout(() => {
                        if (!checkRoomDestruction()) {
                            Rooms[roomCode].guessVille = false
                            songGuessingEndedFunction(currentShuffleOrder)
                            currentLoopStatus = 3

                            const playerSongWho = ShuffleOrder[currentShuffleOrder]

                            if (Rooms[roomCode].sG) {
                                Rooms[roomCode].gameStatus[playerSongWho].GameRoundPoints += 100
                                Rooms[roomCode].gameStatus[playerSongWho].AdditivePoints += 100
                            }

                            if (Rooms[roomCode].aG) {
                                Rooms[roomCode].gameStatus[playerSongWho].GameRoundPoints += 100
                                Rooms[roomCode].gameStatus[playerSongWho].AdditivePoints += 100
                            }


                            for (const playersocketid of RoomToSocketId[roomCode]) {
                                io.to(playersocketid).emit('cleanUpForNewRound', {roundData:Rooms[roomCode].gameStatus})
                            }
                        }
                    }, 30500) // Original: 30500
                    break

                case 3:
                    if (fCalled[3]) { return } else { fCalled[3] = true }

                    setTimeout(() => {
                        if (checkRoomDestruction()) {
                            return
                        }

                        Rooms[roomCode].hn1 = 0
                        Rooms[roomCode].hn2 = 0
                        Rooms[roomCode].sG = false
                        Rooms[roomCode].aG = false

                        if ((shuffleInterval + 1) >= (ShuffleOrder.length)) {
                            for (const playersocketid of RoomToSocketId[roomCode]) {
                                io.to(playersocketid).emit('FinalResults', {roundData:Rooms[roomCode].gameStatus, playerData:Rooms[roomCode].players})
                            }

                            for (const plrSocket of Object.keys(Rooms[roomCode].players)) {
                                Rooms[roomCode].players[plrSocket].chosenSongData = {}
                                Rooms[roomCode].players[plrSocket].isReady = false
                            }

                            Rooms[roomCode].hasStarted = false
                            Rooms[roomCode].atleastOneSubmitted = false
                        } else {
                            for (const plrSocket of Object.keys(Rooms[roomCode].players)) {
                                Rooms[roomCode].players[plrSocket].HasCorrectlyGuessed = false
                                Rooms[roomCode].players[plrSocket].AdditivePoints = 0
                                Rooms[roomCode].players[plrSocket].HasCorrectlyGuessed = false
                            }


                            clearInterval(mainInterval)
                            gameFunction(shuffleInterval + 1)
                        }
                    }, 5000);
                    break
            }
        }, 100)
    }

    gameFunction(0)
}

function playerGameStatus(clientData, clientSocket) {
    if (!socketToRoom[clientSocket.id]) {
        return
    }

    const roomCode = socketToRoom[clientSocket.id]
    let playerData = Rooms[roomCode].players[clientSocket.id]

    // Client got request for start, now waiting for people to arrive at same.
    if (clientData.type == "waiting1") {
        Rooms[roomCode].hn1 += 1
    }

    if (clientData.type == "songloaded") {
        Rooms[roomCode].hn2 += 1

        for (const playersocketid of RoomToSocketId[roomCode]) {
            io.to(playersocketid).emit('playerReady', {
                user:Rooms[roomCode].players[clientSocket.id].Username,
            })
        }
    }
}

io.on("connection", function(socket) {
    console.log(`Socket Connected: ${socket.id}`)

    io.to(socket.id).emit('connected', socket.id)
    socket.on('joinRoom', (clientData) => joinEvent(fixClientData(clientData), socket))
    socket.on('createRoom', (clientData) => createEvent(fixClientData(clientData), socket))
    socket.on('chatEvent', (clientData) => chatEvent(clientData, socket))
    socket.on('leaveRoom', (clientData) => leaveEvent(clientData, socket))
    socket.on('themeChange', (clientData) => themeChange(clientData, socket))
    socket.on('submitSong', (clientData) => submitSong(clientData, socket))
    socket.on('startGame', (clientData) => startGame(clientData, socket))
    socket.on('playerGameStatus', (clientData) => playerGameStatus(clientData, socket))

    socket.on('disconnect', () => {
        leaveEvent({}, socket)
    })

    // socket.on('chat', function(dataClient) {
    //     console.log(dataClient.message)
    //     io.sockets.emit("chatreturn", dataClient)
    // })
})

