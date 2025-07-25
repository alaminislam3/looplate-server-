require("dotenv").config();
const express = require("express");
const app = express();
const cors = require("cors");
const port = process.env.PORT || 5000;
const jwt = require("jsonwebtoken");

const stripe = require("stripe")(process.env.PAYMENT_GATEWAY_KEY);

// Middleware
app.use(cors());
app.use(express.json());

const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@jhank.0gkcofh.mongodb.net/?retryWrites=true&w=majority&appName=Jhank`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).send("Unauthorized");

  const token = authHeader.split(" ")[1];
  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).send("forbidden");
    console.log(err);
    req.user = decoded;
    next();
  });
};

const db = client.db("looplate");
const donationsCollection = db.collection("donations");
const userCollection = db.collection("users");
const donationRequestsCollection = db.collection("donationReq");

const verifyAdmin = async (req, res, next) => {
  const email = req.user?.email;
  const user = await userCollection.findOne({ email });

  if (user?.role !== "admin") {
    return res.status(403).send({ message: "Forbidden: Admin only" });
  }
  next();
};

const verifyRestaurant = async (req, res, next) => {
  const email = req.user?.email;
  const user = await userCollection.findOne({ email });

  if (user?.role !== "restaurant") {
    return res.status(403).send({ message: "Forbidden: Restaurant only" });
  }
  next();
};

const verifyCharity = async (req, res, next) => {
  const email = req.user?.email;
  const user = await userCollection.findOne({ email });

  if (user?.role !== "charity") {
    return res.status(403).send({ message: "Forbidden: Charity only" });
  }
  next();
};

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();

    /* landing page feature section  */
    app.get("/fourcard", async (req, res) => {
      const donations = await donationsCollection
        .find({ isFeatured: true })
        .limit(4)
        .toArray();
      res.send(donations);
    });

    // user checking and updateing
    app.post("/users", async (req, res) => {
      const email = req.body.email;
      const userExists = await userCollection.findOne({ email });
      if (userExists) {
        return res
          .status(200)
          .send({ message: "user already exist ", inserted: false });
      }
      const user = req.body;
      const result = await userCollection.insertOne(user);
      res.send(result);
    });

    // Jwt from login and res page
    app.post("/jwt", (req, res) => {
      const user = req.body; // { email: "user@gmail.com" }
      const token = jwt.sign(user, process.env.JWT_SECRET, {
        expiresIn: "365d",
      });
      res.send({ token });
    });

    /* checking by user email that he is admin or not  */
    app.get("/users/:email/role", async (req, res) => {
      try {
        const email = req.params.email;

        if (!email) {
          return res.status(400).send({ message: "Email is required" });
        }

        const user = await userCollection.findOne({ email });

        if (!user) {
          return res.status(404).send({ message: "User not found" });
        }

        res.send({ role: user.role || "user" });
      } catch (error) {
        console.error("Error getting user role:", error);
        res.status(500).send({ message: "Failed to get role" });
      }
    });
    /* For resturent add donation page  */
    app.post("/donations", verifyToken,verifyRestaurant, async (req, res) => {
      try {
        const donation = req.body;
        const result = await donationsCollection.insertOne(donation);
        res.send(result);
      } catch (error) {
        console.error("Failed to insert donation:", error);
        res.status(500).send({ error: "Something went wrong" });
      }
    });
    // Restaurant : for showing data on my donation page
    // app.get("/donations", async (req, res) => {
    //   const email = req.query.email;
    //   const result = await donationsCollection.find({ email }).toArray();
    //   res.send(result);
    // });
    /* Important :  Restaurant + Admin + ALL USER : Here you getting restaurant donation page data + admin Feature donation data both + all donation page 
    #MAKE YOUR CODE DRY */
    app.get("/donations", verifyToken, async (req, res) => {
      const email = req.query.email;

      let query = {};

      if (email) {
        query.email = email;
      } else {
        query.status = "Verified";
      }

      const result = await donationsCollection.find(query).toArray();
      res.send(result);
    });

    //  For donation update page
    app.get("/donations/:id", async (req, res) => {
      const id = req.params.id;
      const result = await donationsCollection.findOne({
        _id: new ObjectId(id),
      });
      res.send(result);
    });

    //  For donation update page (patch req)
    app.patch("/donations/:id",    verifyToken,verifyRestaurant, async (req, res) => {
      const id = req.params.id;
      const updateData = req.body;

      try {
        const result = await donationsCollection.updateOne(
          { _id: new ObjectId(id) },
          {
            $set: {
              title: updateData.title,
              food_type: updateData.food_type,
              quantity: updateData.quantity,
              pickup_time: updateData.pickup_time,
              location: updateData.location,
              image: updateData.image,
            },
          }
        );

        if (result.modifiedCount > 0) {
          res.send({ success: true, message: "Donation updated successfully" });
        } else {
          res.send({
            success: false,
            message: "No changes made or donation not found",
          });
        }
      } catch (error) {
        console.error("Error updating donation:", error);
        res.status(500).send({ success: false, message: "Server error" });
      }
    });

    // DELETE: Remove a donation by ID
    app.delete("/donations/:id", verifyToken,verifyRestaurant, async (req, res) => {
      const id = req.params.id;
      const result = await donationsCollection.deleteOne({
        _id: new ObjectId(id),
      });
      res.send(result);
    });
    /* New > Restaurant : Requested donation page   */
    app.get("/requested-donation", verifyToken, verifyRestaurant, async (req, res) => {
      const requests = await donationsCollection.find().toArray();
      res.send(requests);
    });

  /* Baki */  app.post("/donation-requests", verifyToken , async (req, res) => {
      try {
        const requestData = req.body;

        // Optional: set default status
        requestData.status = "Pending";

        // insert into 'donations' collection (as per your request)
        const result = await donationsCollection.insertOne(requestData);

        res.send({
          success: true,
          message: "Donation request saved successfully!",
          data: result,
        });
      } catch (error) {
        console.error("Error saving donation request:", error);
        res
          .status(500)
          .send({ success: false, error: "Internal Server Error" });
      }
    });

    // ✅ PATCH: Accept or Reject a request
    app.patch("/donation-requests/:id",  verifyToken, verifyRestaurant ,async (req, res) => {
      try {
        const { id } = req.params;
        const { action, donationTitle } = req.body;

        if (!id || !action || !donationTitle) {
          return res.status(400).json({ error: "Missing fields" });
        }

        if (action === "accepted") {
          // 1. Accept this request
          await donationsCollection.updateOne(
            { _id: new ObjectId(id) },
            { $set: { status: "Accepted" } }
          );

          // 2. Reject all other requests for same donation
          await donationsCollection.updateMany(
            {
              donationtitle: donationTitle,
              _id: { $ne: new ObjectId(id) },
            },
            { $set: { status: "Rejected" } }
          );
        } else if (action === "reject") {
          // Just reject this one
          await donationsCollection.updateOne(
            { _id: new ObjectId(id) },
            { $set: { status: "Rejected" } }
          );
        } else {
          return res.status(400).json({ error: "Invalid action" });
        }

        res.send({ message: "Status updated successfully" });
      } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to update status" });
      }
    });

    // Admin:  data for manage donation page
    app.get("/donations-with-quantity",  verifyToken, verifyAdmin,   async (req, res) => {
      try {
        const result = await donationsCollection
          .find({ quantity: { $exists: true } }) // quantity field আছে এমন ডেটা
          .toArray();

        res.send(result);
      } catch (error) {
        console.error(error);
        res.status(500).send({ message: "Server Error" });
      }
    });

    // update donation status (verify, reject, or any other) {admin}
    app.patch("/donations/status/:id", verifyToken,verifyAdmin, async (req, res) => {
      const id = req.params.id;
      const { status } = req.body;

      try {
        const filter = { _id: new ObjectId(id) };
        const updateDoc = {
          $set: {
            status: status,
          },
        };
        const result = await donationsCollection.updateOne(filter, updateDoc);
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to update status", error });
      }
    });

    // Admin: manage user page
    app.get("/users", verifyToken,verifyAdmin, async (req, res) => {
      const result = await userCollection.find().toArray();
      res.send(result);
    });

    // Admin: manage user page role update
    app.patch("/users/role/:id", verifyToken,verifyAdmin, async (req, res) => {
      const id = req.params.id;
      const { role } = req.body;

      const result = await userCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { role: role } }
      );
      res.send(result);
    });

    // Admin: manage user page delete role
    app.delete("/users/:id", verifyToken,verifyAdmin, async (req, res) => {
      const id = req.params.id;
      const result = await userCollection.deleteOne({ _id: new ObjectId(id) });
      res.send(result);
    });

    // ADmin : make is feature true on Feature donation page
    app.patch("/donations/feature/:id", verifyToken,verifyAdmin, async (req, res) => {
      const id = req.params.id;
      try {
        const filter = { _id: new ObjectId(id) };
        const updateDoc = {
          $set: { isFeatured: true },
        };
        const result = await donationsCollection.updateOne(filter, updateDoc);
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to feature donation", error });
      }
    });
    // Request donation model *
    // Node.js (Express.js example)
    // app.get("/donationReq", async (req, res) => {
    //   const requests = await donationReqCollection.find().toArray();
    //   res.send(requests);
    // });
    // post a review
    app.post("/reviews", async (req, res) => {
      try {
        const review = req.body;
        const result = await db.collection("reviews").insertOne(review);
        res.send(result);
      } catch (err) {
        res.status(500).send({ error: "Failed to post review" });
      }
    });
    // review
    app.get("/reviews", async (req, res) => {
      const { donationId, email } = req.query;

      const query = {};
      if (donationId) query.donationId = donationId;
      if (email) query.email = email;

      try {
        const reviews = await db.collection("reviews").find(query).toArray();
        res.send(reviews);
      } catch (err) {
        res.status(500).send({ error: "Failed to get reviews" });
      }
    });

    //  donation details page add favourite for user + charity
    app.post("/favorites", async (req, res) => {
      try {
        const favorite = req.body;
        // Optional: Prevent duplicate favorites by same user and donation
        const exists = await db.collection("favorites").findOne({
          email: favorite.email,
          donationId: favorite.donationId,
        });

        if (exists) {
          return res
            .status(400)
            .send({ message: "Already added to favorites" });
        }

        const result = await db.collection("favorites").insertOne(favorite);
        res.send(result);
      } catch (err) {
        res.status(500).send({ error: "Failed to add favorite" });
      }
    });

    // User : GET all favorites for a specific user
    app.get("/favorites", async (req, res) => {
      const email = req.query.email;
      const favorites = await db
        .collection("favorites")
        .find({ email })
        .toArray();
      res.send(favorites);
    });
    // user : DELETE a favorite
    app.delete("/favorites/:id", async (req, res) => {
      const id = req.params.id;
      const result = await db
        .collection("favorites")
        .deleteOne({ _id: new ObjectId(id) });
      res.send(result);
    });
    //  user : review data
    app.get("/reviews/user", async (req, res) => {
      try {
        const userEmail = req.query.email;

        if (!userEmail) {
          return res.status(400).json({ error: "Email is required" });
        }

        const reviews = await db
          .collection("reviews")
          .find({ email: userEmail })
          .toArray();
        res.json(reviews);
      } catch (error) {
        console.error("Error fetching user reviews:", error);
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    // user : delete review from db
    app.delete("/reviews/:id", async (req, res) => {
      const id = req.params.id;

      try {
        const result = await db
          .collection("reviews")
          .deleteOne({ _id: new ObjectId(id) });

        if (result.deletedCount === 0) {
          return res.status(404).json({ error: "Review not found" });
        }

        res.send(result);
      } catch (err) {
        console.error("Error deleting review:", err);
        res.status(500).send({ error: "Failed to delete review" });
      }
    });
    // payment intent
    app.post("/create-payment-intent", async (req, res) => {
      const { amount } = req.body;
      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: parseInt(amount),
          currency: "usd",
          payment_method_types: ["card"],
        });

        res.json({ clientSecret: paymentIntent.client_secret });
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    // user :  Charity request
    app.post("/role-requests", async (req, res) => {
      const roleRequest = req.body;
      try {
        const result = await db.collection("charityreq").insertOne(roleRequest);
        res.send(result);
      } catch (error) {
        res.status(500).send({ error: "Failed to save role request." });
      }
    });
    // user transaction history
    app.post("/transactions", async (req, res) => {
      const transaction = req.body;
      try {
        const result = await db
          .collection("transactions")
          .insertOne(transaction);
        res.send(result);
      } catch (error) {
        res.status(500).send({ error: "Failed to save transaction." });
      }
    });

    // Check if customer already pay or not
    app.get("/role-requests/:email", async (req, res) => {
      const email = req.params.email;
      try {
        const result = await db.collection("charityreq").findOne({
          email,
          status: { $in: ["Pending", "Approved"] },
        });
        res.send(result);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch role request." });
      }
    });

    // user transaction history
    app.get("/transactions", async (req, res) => {
      const email = req.query.email;
      if (!email) return res.status(400).send({ error: "Email required" });

      const result = await db
        .collection("transactions")
        .find({ email })
        .toArray();
      res.send(result);
    });

    /* CHARITY ROLE START  */
    //  My request page
    app.get("/donationrequests",verifyToken,verifyCharity, async (req, res) => {
      const email = req.query.email;
      try {
        const result = await db
          .collection("donations")
          .find({ email })
          .toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Server Error", error });
      }
    });
    //charity:   my req delete
    app.delete("/donationrequests/:id", verifyToken,verifyCharity, async (req, res) => {
      const id = req.params.id;
      try {
        const result = await db
          .collection("donationReq")
          .deleteOne({ _id: new ObjectId(id) });
        res.send(result);
      } catch (err) {
        res.status(500).send({ error: "Failed to delete request" });
      }
    });
    //   Charity :  accepted donation req for charity
    app.get("/donationrequests/accepted",  verifyToken,verifyCharity, async (req, res) => {
      const email = req.query.email;
      const result = await db
        .collection("donationReq")
        .find({ email, status: "assigned" })
        .toArray();
      res.send(result);
    });
    // charity : confirm pick up || request dontion
    app.patch("/donationrequests/pickup/:id",verifyToken,verifyCharity, async (req, res) => {
      const id = req.params.id;

      try {
        const result = await db
          .collection("donations")
          .updateOne(
            { _id: new ObjectId(id) },
            { $set: { status: "Picked Up" } }
          );

        res.send(result);
      } catch (error) {
        console.error("Error updating pickup status:", error);
        res.status(500).send({ message: "Something went wrong." });
      }
    });
    // charity :  Recieved donation
    // Get all donations with status "Picked Up"
    app.get("/donationrequests/pickedup", verifyToken,verifyCharity, async (req, res) => {
      try {
        const result = await db
          .collection("donations")
          .find({ status: "Accepted" })
          .toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ error: "Failed to get picked up donations" });
      }
    });

    app.get("/donationrequests/Collected", verifyToken,verifyCharity, async (req, res) => {
      try {
        const collectedRequests = await db
          .collection("donations")
          .find({ status: "Picked Up" })
          .toArray();
        res.send(collectedRequests);
      } catch (error) {
        res
          .status(500)
          .send({ message: "Failed to fetch collected requests", error });
      }
    });

    // review
    app.post("/reviews", async (req, res) => {
      try {
        const review = req.body;
        const result = await db.collection("reviews").insertOne(review);
        res.send(result);
      } catch (error) {
        console.error("Failed to post review:", error);
        res.status(500).send({ error: "Failed to post review" });
      }
    });
    // charity transaction history
    app.get("/charitytransactions", verifyToken,verifyCharity, async (req, res) => {
      try {
        const result = await db.collection("transactions").find().toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch transactions" });
      }
    });
    // admin : get manage role req page data
    app.get("/charityrequests", verifyToken,verifyAdmin, async (req, res) => {
      try {
        const result = await db.collection("charityreq").find().toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch role requests" });
      }
    });
    // admin: handle approve and delete funtionality in maanage role req page
    app.patch("/charityrequests/approve/:id",verifyToken,verifyAdmin, async (req, res) => {
      const id = req.params.id;

      try {
        const result = await db.collection("charityreq").updateOne(
          { _id: new ObjectId(id) },
          {
            $set: {
              status: "Approved",
            },
          }
        );

        // ✅ ইউজারের রোলও আপডেট করো (যদি আলাদা ইউজার collection থাকে)
        const charityRequest = await db
          .collection("charityreq")
          .findOne({ _id: new ObjectId(id) });
        if (charityRequest?.email) {
          await db
            .collection("users")
            .updateOne(
              { email: charityRequest.email },
              { $set: { role: "charity" } }
            );
        }

        res.send(result);
      } catch (error) {
        res.status(500).send({ error: "Failed to approve request" });
      }
    });
    // admin : delete funtionality in maanage role req page
    app.patch("/charityreq/reject/:id",verifyToken,verifyAdmin, async (req, res) => {
      const id = req.params.id;

      try {
        const result = await db.collection("charityreq").updateOne(
          { _id: new ObjectId(id) },
          {
            $set: {
              status: "Rejected",
            },
          }
        );
        res.send(result);
      } catch (error) {
        res.status(500).send({ error: "Failed to reject request" });
      }
    });
    // admin : manage req (show all charity req)
    app.get("/admindonationrequests",verifyToken,verifyAdmin, async (req, res) => {
      try {
        const result = await db.collection("donationReq").find().toArray();
        res.send(result);
      } catch (err) {
        res.status(500).send({ error: "Failed to get donation requests" });
      }
    });

    app.delete("/admindonationrequests/:id",verifyToken,verifyAdmin, async (req, res) => {
      const id = req.params.id;
      try {
        const result = await db
          .collection("donationReq")
          .deleteOne({ _id: new ObjectId(id) });
        res.send(result);
      } catch (err) {
        res.status(500).send({ error: "Failed to delete request" });
      }
    });

    // homepage : latest charity request
    // GET /latest-charity-requests
    app.get("/latest-charity-requests", async (req, res) => {
      const charityRequests = await db
        .collection("charityreq")
        .find()
        .sort({ _id: -1 })
        .limit(3)
        .toArray();

      const enriched = await Promise.all(
        charityRequests.map(async (req) => {
          const user = await db
            .collection("users")
            .findOne({ email: req.email });
          return {
            ...req,
            image:
              user?.photoURL || "https://i.ibb.co/2sWgZgZ/default-charity.png", // fallback
          };
        })
      );

      res.send(enriched);
    });

    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!"
    );
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("DO faster Alamin!");
});

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});
